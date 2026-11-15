import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const workerSource = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

// Overrides allow subsequent tests to supply fetch and CacheStorage fakes.
export function createServiceWorkerHarness({ cacheNames = [], ...overrides } = {}) {
  const listeners = new Map();
  const remainingCaches = new Set(cacheNames);
  const deletedCaches = [];
  const operations = [];
  const self = {
    location: { origin: "https://card-reader.test" },
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    clients: {
      async claim() {
        operations.push("claim");
      },
    },
    async skipWaiting() {},
  };
  const caches = {
    async keys() {
      return [...remainingCaches];
    },
    async delete(key) {
      deletedCaches.push(key);
      operations.push(`delete:${key}`);
      return remainingCaches.delete(key);
    },
  };
  const context = { self, caches, URL, Response, Request, ...overrides };
  runInNewContext(workerSource, context, { filename: "sw.js" });

  return {
    context,
    listeners,
    remainingCaches,
    deletedCaches,
    operations,
    startDispatch(type, properties = {}) {
      const pending = [];
      let dispatching = true;
      let response;
      const listener = listeners.get(type);
      assert.ok(listener, `Missing ${type} listener`);
      listener({
        ...properties,
        waitUntil(promise) {
          assert.ok(dispatching, "waitUntil must be registered synchronously");
          pending.push(promise);
        },
        respondWith(promise) { response = promise; },
      });
      dispatching = false;
      return { response: Promise.resolve(response), completion: Promise.all(pending) };
    },
    async dispatch(type, properties = {}) {
      const { response, completion } = this.startDispatch(type, properties);
      await completion;
      return response;
    },
  };
}

test("activation removes only obsolete app-owned caches and claims clients afterward", async () => {
  const obsolete = [
    "card-reader-app-shell-v1",
    "card-reader-app-shell-v3",
    "card-reader-app-shell-v4",
    "card-reader-app-shell-v5",
    "card-reader-app-shell-v6",
    "card-reader-app-shell-v7",
    "card-reader-app-shell-v8",
    "card-reader-app-shell-v9",
    "card-reader-app-shell-v10",
    "card-reader-app-shell-v11",
    "card-reader-app-shell-v12",
    "card-reader-deck-assets-v1",
    "card-reader-deck-assets-v2",
    "app-shell-v1",
    "app-shell-v2",
    "app-shell-v3",
    "deck-assets-v1",
    "deck-assets-v2",
  ];
  const preserved = [
    "card-reader-app-shell-v13",
    "card-reader-deck-assets-v3",
    "another-app-cache",
    "app-shell-v4",
    "deck-assets-v3",
    "card-reader-preferences",
    "other-card-reader-app-shell-v1",
    "card-reader-app-shell",
  ];
  const harness = createServiceWorkerHarness({ cacheNames: [...obsolete, ...preserved] });

  await harness.dispatch("activate");

  assert.deepEqual(harness.deletedCaches, obsolete);
  assert.deepEqual([...harness.remainingCaches], preserved);
  assert.deepEqual(harness.operations, [...obsolete.map((key) => `delete:${key}`), "claim"]);
});

test("activation claims clients when there are no obsolete caches", async () => {
  const harness = createServiceWorkerHarness({
    cacheNames: ["card-reader-app-shell-v13", "card-reader-deck-assets-v3", "unrelated"],
  });

  await harness.dispatch("activate");

  assert.deepEqual(harness.deletedCaches, []);
  assert.equal(harness.remainingCaches.size, 3);
  assert.deepEqual(harness.operations, ["claim"]);
});

function cacheKey(key) {
  const url = new URL(typeof key === "string" ? key : key.url, "https://card-reader.test");
  return url.origin === "https://card-reader.test" ? url.pathname + url.search : url.href;
}

function discoveryHarness({ caches, fetch } = {}) {
  const stores = new Map();
  const writes = [];
  const shellFiles = [];
  const storage = caches || {
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(key) {
      for (const entries of stores.values()) {
        if (entries.has(cacheKey(key))) return entries.get(cacheKey(key)).clone();
      }
    },
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async keys() {
          return [...entries.keys()].map((key) => new Request(new URL(key, "https://card-reader.test")));
        },
        async match(key) { return entries.get(cacheKey(key))?.clone(); },
        async put(key, response) {
          key = cacheKey(key);
          writes.push({ name, key });
          entries.set(key, response.clone());
        },
        async addAll(files) {
          shellFiles.push(...files);
          for (const file of files) entries.set(cacheKey(file), new Response(`shell:${file}`));
        },
      };
    },
  };
  const harness = createServiceWorkerHarness({ caches: storage, fetch });
  return {
    ...harness, storage, stores, writes, shellFiles,
    request(path = "/api/decks") {
      return harness.dispatch("fetch", {
        request: new Request(`https://card-reader.test${path}`),
      });
    },
  };
}

test("install precaches imported setup modules for offline fetch and preserves them on activation", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  await harness.storage.open("card-reader-app-shell-v12");
  await harness.storage.open("card-reader-deck-assets-v3");
  await harness.storage.open("unrelated");
  await harness.dispatch("install");
  // Include transitive imports, not only the new renderer entry point.
  const modules = ["/styles.css", "/app.js", "/chosen-cards-ui.js", "/reading-draft.js", "/reading-validation.js", "/deck-cache.js", "/app-core.js", "/app-ui.js", "/app-share.js"];
  for (const module of modules) assert.ok(harness.shellFiles.includes(module), module);
  await harness.dispatch("activate");
  assert.equal(harness.stores.has("card-reader-app-shell-v12"), false);
  assert.deepEqual(harness.operations, ["claim"]);
  for (const name of ["card-reader-app-shell-v13", "card-reader-deck-assets-v3", "unrelated"]) assert.equal(harness.stores.has(name), true);
  for (const module of modules) {
    const response = await harness.request(module);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), `shell:${module}`);
  }
});

const manifestPath = "/decks/custom/cards.json";
const imagePath = "/decks/custom/card.jpg";
const originalManifest = [{ filename: "card.jpg" }];

function startDeckRequest(harness, path, options) {
  return harness.startDispatch("fetch", {
    request: new Request(`https://card-reader.test${path}`, options),
  });
}

async function seed(harness, path, response) {
  const cache = await harness.storage.open("card-reader-deck-assets-v3");
  await cache.put(path, response);
  return cache;
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

const customDecks = [{
  id: "custom", manifestPath: "/decks/custom/cards.json", basePath: "/decks/custom",
}];

test("install migrates usable old deck data before failed refresh and activation", async () => {
  for (const failure of [new Error("offline"), new Response("down", { status: 503 })]) {
    const fetched = [];
    const harness = discoveryHarness({ fetch: async (request) => {
      fetched.push(cacheKey(request));
      // Seeding must finish before the first network request.
      assert.ok(harness.stores.get("card-reader-deck-assets-v3").has(imagePath));
      if (failure instanceof Error) throw failure;
      return failure.clone();
    } });
    const old = await harness.storage.open("deck-assets-v2");
    await old.put("/api/decks", Response.json(customDecks));
    await old.put(manifestPath, Response.json(originalManifest));
    await old.put(imagePath, new Response("old image"));
    await harness.dispatch("install");
    await harness.dispatch("activate");
    assert.equal(harness.stores.has("deck-assets-v2"), false);
    const current = await harness.storage.open("card-reader-deck-assets-v3");
    assert.deepEqual(await (await current.match("/api/decks")).json(), customDecks);
    assert.deepEqual(await (await current.match(manifestPath)).json(), originalManifest);
    assert.equal(await (await current.match(imagePath)).text(), "old image");
    assert.ok(fetched.includes(imagePath));
  }
});

test("migration preserves a complete old manifest when an added card fails to cache", async () => {
  for (const failure of ["network", "http", "quota"]) {
    const addedPath = "/decks/custom/added.jpg";
    const fresh = [...originalManifest, { filename: "added.jpg" }];
    const decks = [{ ...customDecks[0], cardback: "/decks/custom/back.jpg" }];
    const harness = discoveryHarness({ fetch: async (request) => {
      const path = cacheKey(request);
      if (path === "/api/decks") return Response.json(decks);
      if (path === manifestPath) return Response.json(fresh);
      if (path === addedPath && failure === "network") throw new Error("offline");
      if (path === addedPath && failure === "http") return new Response("down", { status: 503 });
      return new Response("fresh image");
    } });
    const old = await harness.storage.open("deck-assets-v2");
    await old.put("/api/decks", Response.json(decks));
    await old.put(manifestPath, Response.json(originalManifest));
    await old.put(imagePath, new Response("old image"));
    await old.put(decks[0].cardback, new Response("old back"));
    if (failure === "quota") {
      const open = harness.storage.open.bind(harness.storage);
      harness.storage.open = async (name) => {
        const cache = await open(name);
        const put = cache.put.bind(cache);
        cache.put = async (key, response) => {
          if (cacheKey(key) === addedPath) throw new Error("quota");
          return put(key, response);
        };
        return cache;
      };
    }
    await harness.dispatch("install");
    await harness.dispatch("activate");
    assert.equal(harness.stores.has("deck-assets-v2"), false);
    const cache = await harness.storage.open("card-reader-deck-assets-v3");
    assert.deepEqual(await (await cache.match(manifestPath)).json(), originalManifest);
    assert.ok((await cache.match(imagePath)).ok);
    assert.ok((await cache.match(decks[0].cardback)).ok);
    assert.equal(await cache.match(addedPath), undefined);
  }
});

test("migration prefers newest owned source, preserves current entries, and ignores unrelated data", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  for (const name of ["deck-assets-v1", "card-reader-deck-assets-v2", "card-reader-deck-assets-v10"]) {
    const source = await harness.storage.open(name);
    await source.put(imagePath, new Response(name));
    await source.put(manifestPath, Response.json(originalManifest));
    await source.put("/api/decks", Response.json(customDecks));
    await source.put("/decks/custom/current.jpg", new Response(name));
    await source.put("https://foreign.test/decks/custom/foreign.jpg", new Response("foreign"));
    await source.put("https://foreign.test/api/decks", Response.json(customDecks));
    await source.put("/api/decks?variant=1", Response.json(customDecks));
    await source.put("/app.js", new Response("arbitrary"));
    await source.put("/decks/custom/invalid.json", Response.json([{}]));
    await source.put("/decks/custom/failed.jpg", new Response("down", { status: 503 }));
  }
  for (const name of ["another-app", "app-shell-v2", "card-reader-app-shell-v2", "deck-assets-v3"]) {
    const unrelated = await harness.storage.open(name);
    await unrelated.put("/decks/custom/unrelated.jpg", new Response("unrelated"));
  }
  const current = await seed(harness, "/decks/custom/current.jpg", new Response("current"));
  const currentDecks = [{ ...customDecks[0], id: "current" }];
  const currentManifest = [{ filename: "card.jpg", name: "Current" }];
  await current.put("/api/decks", Response.json(currentDecks));
  await current.put(manifestPath, Response.json(currentManifest));
  await harness.dispatch("install");
  assert.deepEqual(await (await current.match("/api/decks")).json(), currentDecks);
  assert.deepEqual(await (await current.match(manifestPath)).json(), currentManifest);
  assert.equal(await (await current.match(imagePath)).text(), "card-reader-deck-assets-v10");
  assert.equal(await (await current.match("/decks/custom/current.jpg")).text(), "current");
  assert.deepEqual([...harness.stores.get("card-reader-deck-assets-v3").keys()].sort(),
    ["/api/decks", manifestPath, imagePath, "/decks/custom/current.jpg"].sort());
});

test("migration storage errors reject install without skipping waiting or refreshing", async () => {
  for (const operation of ["list", "open", "keys", "match", "put"]) {
    let fetched = false;
    const harness = discoveryHarness({ fetch: async () => {
      fetched = true;
      throw new Error("unexpected fetch");
    } });
    const old = await harness.storage.open("card-reader-deck-assets-v2");
    await old.put(imagePath, new Response("old"));
    const storage = harness.storage;
    const originalOpen = storage.open.bind(storage);
    if (operation === "list") storage.keys = async () => { throw new Error("migration failed"); };
    storage.open = async (name) => {
      if (operation === "open" && name === "card-reader-deck-assets-v2") throw new Error("migration failed");
      const cache = await originalOpen(name);
      const target = operation === "put" ? "card-reader-deck-assets-v3" : "card-reader-deck-assets-v2";
      if (name === target && ["keys", "match", "put"].includes(operation)) {
        cache[operation] = async () => { throw new Error("migration failed"); };
      }
      return cache;
    };
    let skipped = false;
    harness.context.self.skipWaiting = async () => { skipped = true; };
    await assert.rejects(harness.dispatch("install"), /migration failed/);
    assert.equal(skipped, false);
    assert.equal(fetched, false);
    assert.equal(harness.stores.has("card-reader-deck-assets-v2"), true);
  }
});

test("discovery persists query variants and survives offline requests and worker installs", async () => {
  const harness = discoveryHarness({ fetch: async () => Response.json(customDecks) });
  assert.deepEqual(await (await harness.request("/api/decks?refresh=1")).json(), customDecks);
  assert.deepEqual(harness.writes, [{ name: "card-reader-deck-assets-v3", key: "/api/decks" }]);

  const offline = discoveryHarness({
    caches: harness.storage,
    fetch: async () => { throw new Error("offline"); },
  });
  assert.deepEqual(await (await offline.request()).json(), customDecks);
  assert.deepEqual(await offline.context.fetchDeckDefinitionsForCache(), customDecks);
  await offline.dispatch("install");
  assert.ok(harness.shellFiles.includes("/deck-cache.js"));
  assert.ok(harness.shellFiles.includes("/reading-draft.js"));
});

test("invalid discovery and HTTP failures never overwrite last good discovery", async () => {
  let next = Response.json(customDecks);
  const harness = discoveryHarness({ fetch: async () => next.clone() });
  await harness.request();
  const failures = [
    new Response("unavailable", { status: 503 }),
    new Response("not json"),
    Response.json({ decks: customDecks }),
    Response.json([{}]),
    Response.json([{ ...customDecks[0], id: " " }]),
    Response.json([{ ...customDecks[0], manifestPath: null }]),
    Response.json([{ ...customDecks[0], basePath: 7 }]),
  ];
  for (next of failures) {
    assert.deepEqual(await (await harness.request()).json(), customDecks);
    assert.deepEqual(await harness.context.fetchDeckDefinitionsForCache(), customDecks);
  }
  assert.equal(harness.writes.length, 1);
});

test("empty discovery is valid and suppresses built-in install fallback", async () => {
  const harness = discoveryHarness({ fetch: async () => Response.json([]) });
  assert.deepEqual(await (await harness.request()).json(), []);
  harness.context.fetch = async () => { throw new Error("offline"); };
  assert.deepEqual(await harness.context.fetchDeckDefinitionsForCache(), []);
});

test("cold offline discovery reports unavailable and install uses built-ins", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  assert.equal((await harness.request()).status, 503);
  const defs = await harness.context.fetchDeckDefinitionsForCache();
  assert.deepEqual(Array.from(defs, (deck) => deck.basePath), ["/decks/cbd-tarot", "/decks/rw-tarot"]);
  assert.equal(harness.writes.length, 0);
});

test("invalid persisted discovery is ignored", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  const cache = await harness.storage.open("card-reader-deck-assets-v3");
  await cache.put("/api/decks", Response.json([{}]));
  assert.equal((await harness.request()).status, 503);
  assert.equal((await harness.context.fetchDeckDefinitionsForCache()).length, 2);
});

test("manifests refresh corrected metadata and use HTTP cache revalidation", async () => {
  const calls = [];
  let manifest = originalManifest;
  const harness = discoveryHarness({ fetch: async (request, options) => {
    calls.push(options);
    return Response.json(manifest);
  } });
  await seed(harness, "/api/decks", Response.json(customDecks));
  await seed(harness, imagePath, new Response("original image"));
  await seed(harness, "/decks/custom/corrected.jpg", new Response("corrected image"));
  assert.deepEqual(await (await harness.request(manifestPath)).json(), originalManifest);
  manifest = { cards: [{ filename: "corrected.jpg", name: "Corrected" }] };
  assert.deepEqual(await (await harness.request(manifestPath)).json(), manifest);
  assert.ok(calls.every((options) => options.cache === "no-cache"));
  const cache = await harness.storage.open("card-reader-deck-assets-v3");
  assert.deepEqual(await (await cache.match(manifestPath)).json(), manifest);
});

test("fresh controlled manifest responses publish only after cards and the discovered cardback are cached", async () => {
  const fresh = [...originalManifest, { filename: "added.jpg" }];
  const deck = { ...customDecks[0], cardback: "/decks/custom/back.jpg" };
  const harness = discoveryHarness({ fetch: async () => Response.json(fresh) });
  const cache = await seed(harness, "/api/decks", Response.json([deck]));
  await cache.put(manifestPath, Response.json(originalManifest));
  await cache.put(imagePath, new Response("old image"));
  const writes = harness.writes.length;
  assert.deepEqual(await (await harness.request(manifestPath)).json(), fresh);
  assert.deepEqual(await (await cache.match(manifestPath)).json(), originalManifest);
  assert.equal(harness.writes.length, writes);
  await cache.put("/decks/custom/added.jpg", new Response("added image"));
  assert.deepEqual(await (await harness.request(manifestPath)).json(), fresh);
  assert.deepEqual(await (await cache.match(manifestPath)).json(), originalManifest);
  await cache.put(deck.cardback, new Response("back"));
  await harness.request(manifestPath);
  assert.deepEqual(await (await cache.match(manifestPath)).json(), fresh);
});

test("manifest publication quota failure preserves old metadata without losing the fresh response", async () => {
  const fresh = [...originalManifest, { filename: "added.jpg" }];
  const harness = discoveryHarness({ fetch: async () => Response.json(fresh) });
  const cache = await seed(harness, "/api/decks", Response.json(customDecks));
  await cache.put(manifestPath, Response.json(originalManifest));
  await cache.put(imagePath, new Response("old image"));
  await cache.put("/decks/custom/added.jpg", new Response("added image"));
  const open = harness.storage.open.bind(harness.storage);
  let attempted = false;
  harness.storage.open = async (name) => {
    const result = await open(name);
    const put = result.put.bind(result);
    result.put = async (key, response) => {
      if (cacheKey(key) === manifestPath) {
        attempted = true;
        throw new Error("quota");
      }
      return put(key, response);
    };
    return result;
  };
  assert.deepEqual(await (await harness.request(manifestPath)).json(), fresh);
  assert.equal(attempted, true);
  assert.deepEqual(await (await cache.match(manifestPath)).json(), originalManifest);
});

test("install publishes fresh manifest after downloading all referenced assets", async () => {
  const fresh = [...originalManifest, { filename: "added.jpg" }];
  const deck = { ...customDecks[0], cardback: "/decks/custom/back.jpg" };
  const harness = discoveryHarness({ fetch: async (request) => {
    const path = cacheKey(request);
    if (path === "/api/decks") return Response.json([deck]);
    if (path === manifestPath) return Response.json(fresh);
    return new Response("image");
  } });
  const cache = await seed(harness, manifestPath, Response.json(originalManifest));
  await seed(harness, imagePath, new Response("old"));
  await harness.dispatch("install");
  assert.deepEqual(await (await cache.match(manifestPath)).json(), fresh);
  const writes = harness.writes.map(({ key }) => key);
  assert.ok(writes.lastIndexOf(manifestPath) > writes.lastIndexOf("/decks/custom/added.jpg"));
  assert.ok(writes.lastIndexOf(manifestPath) > writes.lastIndexOf(deck.cardback));
});

test("cold or unknown custom manifests remain online-only without complete discovery and assets", async () => {
  const harness = discoveryHarness({ fetch: async () => Response.json(originalManifest) });
  const cache = await harness.storage.open("card-reader-deck-assets-v3");
  assert.deepEqual(await (await harness.request(manifestPath)).json(), originalManifest);
  assert.equal(await cache.match(manifestPath), undefined);
  await cache.put(imagePath, new Response("image"));
  for (const discovery of [null, [{}], [{ ...customDecks[0], manifestPath: "/decks/other/cards.json" }]]) {
    if (discovery) await cache.put("/api/decks", Response.json(discovery));
    await harness.request(manifestPath);
    assert.equal(await cache.match(manifestPath), undefined);
  }
});

test("built-in manifest publication uses fallback assets unless matching discovery overrides them", async () => {
  const path = "/decks/cbd-tarot/cbd-tarot.json";
  const harness = discoveryHarness({ fetch: async () => Response.json(originalManifest) });
  const cache = await seed(harness, "/api/decks", Response.json([{}]));
  await cache.put("/decks/cbd-tarot/card.jpg", new Response("card"));
  await harness.request(path);
  assert.equal(await cache.match(path), undefined);
  await cache.put("/decks/cbd-tarot/cardback.jpg", new Response("back"));
  await harness.request(path);
  assert.deepEqual(await (await cache.match(path)).json(), originalManifest);
  const fresh = [{ filename: "added.jpg" }];
  harness.context.fetch = async () => Response.json(fresh);
  await cache.put("/api/decks", Response.json([{
    id: "override", manifestPath: path, basePath: "/decks/override", cardback: "/decks/override/back.jpg",
  }]));
  await cache.put("/decks/cbd-tarot/added.jpg", new Response("wrong location"));
  await harness.request(path);
  assert.deepEqual(await (await cache.match(path)).json(), originalManifest);
  await cache.put("/decks/override/added.jpg", new Response("card"));
  await cache.put("/decks/override/back.jpg", new Response("back"));
  await harness.request(path);
  assert.deepEqual(await (await cache.match(path)).json(), fresh);
});

test("manifest failures never poison a good cache, including install fallback", async () => {
  let next;
  const harness = discoveryHarness({ fetch: async () => {
    if (next instanceof Error) throw next;
    return next.clone();
  } });
  const cache = await seed(harness, manifestPath, Response.json(originalManifest));
  const writes = harness.writes.length;
  for (next of [
    new Error("offline"), new Response("down", { status: 503 }),
    new Response("not JSON"), Response.json({}), Response.json([{}]),
    Response.json([{ filename: " " }]), Response.json([{ filename: 7 }]),
    Response.json([{ filename: "../escape.jpg" }]), Response.json({ cards: null }),
  ]) {
    assert.deepEqual(await (await harness.request(manifestPath)).json(), originalManifest);
    assert.deepEqual(await harness.context.cacheManifest(cache, manifestPath), originalManifest);
  }
  assert.equal(harness.writes.length, writes);
  for (next of [Response.json([]), Response.json({ cards: [] })]) {
    assert.deepEqual(await (await harness.request(manifestPath)).json(), await next.clone().json());
  }
});

test("install downloads images from the last good manifest when metadata refresh fails", async () => {
  const fetched = [];
  const harness = discoveryHarness({ fetch: async (request, options) => {
    fetched.push({ path: cacheKey(request), options });
    throw new Error("offline");
  } });
  await seed(harness, "/api/decks", Response.json(customDecks));
  await seed(harness, manifestPath, Response.json(originalManifest));
  await harness.dispatch("install");
  assert.ok(fetched.some(({ path }) => path === imagePath));
  assert.equal(fetched.find(({ path }) => path === manifestPath).options.cache, "no-cache");
});

test("cold invalid or offline manifests are unavailable and invalid persisted data is ignored", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  assert.equal((await harness.request(manifestPath)).status, 503);
  const cache = await seed(harness, manifestPath, Response.json([{}]));
  assert.equal((await harness.request(manifestPath)).status, 503);
  assert.equal(await harness.context.cacheManifest(cache, manifestPath), null);
});

test("image response does not wait for refresh but event lifetime covers the cache write", async () => {
  const network = deferred();
  const harness = discoveryHarness({ fetch: () => network.promise });
  const cache = await seed(harness, imagePath, new Response("old"));
  const event = startDeckRequest(harness, imagePath);
  let finished = false;
  event.completion.then(() => { finished = true; });
  // A timeout makes a blocking implementation fail instead of hanging the suite.
  const timeout = deferred();
  const timer = setTimeout(() => timeout.resolve("timed out"), 1000);
  try {
    const response = await Promise.race([event.response, timeout.promise]);
    assert.notEqual(response, "timed out");
    assert.equal(await response.text(), "old");
    assert.equal(finished, false);
    assert.equal(await (await cache.match(imagePath)).text(), "old");
    network.resolve(new Response("new"));
    await event.completion;
    assert.equal(await (await cache.match(imagePath)).text(), "new");
  } finally {
    clearTimeout(timer);
    network.resolve(new Response("cleanup"));
  }
});

test("image offline and HTTP errors preserve cached images, including explicit refresh", async () => {
  for (const failure of [new Error("offline"), new Response("down", { status: 503 })]) {
    const harness = discoveryHarness({ fetch: async () => {
      if (failure instanceof Error) throw failure;
      return failure.clone();
    } });
    const cache = await seed(harness, imagePath, new Response("good"));
    for (const mode of ["default", "reload", "no-cache"]) {
      const event = startDeckRequest(harness, imagePath, { cache: mode });
      assert.equal(await (await event.response).text(), "good");
      await event.completion;
      assert.equal(await (await cache.match(imagePath)).text(), "good");
    }
    assert.equal(harness.writes.length, 1);
  }
});

test("explicit reload and no-cache images await fresh network rather than stale cache", async () => {
  for (const mode of ["reload", "no-cache"]) {
    const network = deferred();
    const harness = discoveryHarness({ fetch: () => network.promise });
    const cache = await seed(harness, imagePath, new Response("old"));
    const event = startDeckRequest(harness, imagePath, { cache: mode });
    let returned = false;
    event.response.then(() => { returned = true; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(returned, false);
    network.resolve(new Response("fresh"));
    assert.equal(await (await event.response).text(), "fresh");
    await event.completion;
    assert.equal(await (await cache.match(imagePath)).text(), "fresh");
  }
});

test("cold images cache successes, not HTTP errors, and propagate offline errors", async () => {
  const harness = discoveryHarness({ fetch: async () => new Response("fresh") });
  assert.equal(await (await harness.request(imagePath)).text(), "fresh");
  assert.equal(harness.writes.length, 1);
  const failed = discoveryHarness({ fetch: async () => new Response("down", { status: 503 }) });
  assert.equal((await failed.request(imagePath)).status, 503);
  assert.equal(failed.writes.length, 0);
  const offline = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  await assert.rejects(offline.request(imagePath), /offline/);
});

test("storage failures do not lose successful network manifests or images", async () => {
  for (const caches of [
    { async open() { throw new Error("unavailable"); } },
    { async open() { return {
      async match() { return undefined; },
      async put() { throw new Error("quota"); },
    }; } },
    { async open() { return {
      async match() { throw new Error("read failed"); },
      async put() { throw new Error("quota"); },
    }; } },
  ]) {
    const harness = discoveryHarness({ caches, fetch: async () => Response.json(originalManifest) });
    assert.deepEqual(await (await harness.request(manifestPath)).json(), originalManifest);
    assert.deepEqual(await harness.context.cacheManifest(null, manifestPath), originalManifest);
    harness.context.fetch = async () => new Response("fresh image");
    assert.equal(await (await harness.request(imagePath)).text(), "fresh image");
  }
});

test("cache write and open failures do not discard valid online discovery", async () => {
  for (const caches of [
    { async open() { throw new Error("storage unavailable"); } },
    { async open() { return { async put() { throw new Error("quota exceeded"); } }; } },
  ]) {
    const harness = discoveryHarness({ caches, fetch: async () => Response.json(customDecks) });
    assert.deepEqual(await (await harness.request()).json(), customDecks);
    assert.deepEqual(await harness.context.fetchDeckDefinitionsForCache(), customDecks);
  }
});
