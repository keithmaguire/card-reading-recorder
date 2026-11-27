import test from "node:test";
import assert from "node:assert/strict";
import { cacheDeckForOffline, findCachedDeckIds, DECK_CACHE_NAME } from "./deck-cache.js";

const deck = {
  id: "custom", manifestPath: "/decks/custom/custom.json", cardback: "/decks/custom/back.jpg",
  cards: [{ imagePath: "/decks/custom/one.jpg" }, { imagePath: "/decks/custom/two.jpg" }],
};
const definition = { id: deck.id, manifestPath: deck.manifestPath, basePath: "/decks/custom", cardback: deck.cardback };
const definitions = [definition];
const manifest = { cards: [{ filename: "one.jpg" }, { filename: "two.jpg" }] };
const requiredUrls = ["/decks/catalog.json", deck.manifestPath, deck.cardback, ...deck.cards.map((card) => card.imagePath)];
function memoryCache() {
  const entries = new Map();
  return {
    entries,
    async open(name) { assert.equal(name, DECK_CACHE_NAME); return this; },
    async addAll(requests) {
      for (const request of requests) {
        assert.equal(request.cache, "reload");
        entries.set(new URL(request.url).pathname, new Response("image"));
      }
    },
    async put(url, response) { entries.set(url, response.clone()); },
    async match(url) { return entries.get(url)?.clone(); },
  };
}
const fetchManifest = async (url, options) => {
  assert.ok([deck.manifestPath, "/decks/catalog.json"].includes(url));
  assert.equal(options.cache, "reload");
  return Response.json(url === "/decks/catalog.json" ? definitions : manifest);
};
const prepare = (cache) => cacheDeckForOffline(deck, definitions, cache, fetchManifest);

test("offline recaching includes discovery, valid manifest, back and every card", async () => {
  const cache = memoryCache();
  await prepare(cache);
  assert.deepEqual([...cache.entries.keys()].sort(), [...requiredUrls].sort());
  assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), definitions);
  assert.deepEqual(await (await cache.match(deck.manifestPath)).json(), manifest);
  assert.deepEqual([...await findCachedDeckIds([deck], cache)], ["custom"]);
});

test("stale first-use downloads preserve newer empty and nonempty catalogs", async () => {
  for (const current of [[], [{ ...definition, id: "new-publication" }]]) {
    for (const timing of ["before", "during"]) {
      const cache = memoryCache();
      await cache.put("/api/decks", Response.json(definitions));
      if (timing === "before") await cache.put("/decks/catalog.json", Response.json(current));
      const addAll = cache.addAll.bind(cache);
      cache.addAll = async (requests) => {
        await addAll(requests);
        if (timing === "during") await cache.put("/decks/catalog.json", Response.json(current));
      };
      await prepare(cache);
      assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), current);
      assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
      assert.deepEqual(await (await cache.match(deck.manifestPath)).json(), manifest);
      assert.ok(await cache.match(deck.cardback), "downloaded assets remain available");
    }
  }
});

test("first-use caching preserves migration-only legacy discovery rather than stale page definitions", async () => {
  const cache = memoryCache();
  const legacy = [{ ...definition, id: "legacy-publication" }];
  await cache.put("/api/decks", Response.json(legacy));
  await prepare(cache);
  assert.equal(await cache.match("/decks/catalog.json"), undefined);
  assert.deepEqual(await (await cache.match("/api/decks")).json(), legacy);
});

test("delayed absent lookup and legacy read never republish stale page or cached discovery", { timeout: 3000 }, async () => {
  for (const legacy of [false, true]) {
    for (const current of [[], [{ ...definition, id: "concurrent-publication" }]]) {
      for (const operation of ["readiness", "first-use"]) {
        const cache = memoryCache();
        await prepare(cache);
        cache.entries.delete("/decks/catalog.json");
        if (legacy) await cache.put("/api/decks", Response.json(definitions));
        let release, entered;
        const gate = new Promise((resolve) => { release = resolve; });
        const lookup = new Promise((resolve) => { entered = resolve; });
        const match = cache.match.bind(cache);
        let delayed = false;
        cache.match = async (key) => {
          const snapshot = await match(key);
          if (key === "/decks/catalog.json" && !delayed) {
            delayed = true;
            entered();
            await gate;
          }
          return snapshot;
        };
        const pending = operation === "readiness" ? findCachedDeckIds([deck], cache) :
          cacheDeckForOffline(deck, definitions, cache, async (url) => {
            if (url === "/decks/catalog.json") throw new Error("offline");
            return Response.json(manifest);
          });
        await lookup;
        await cache.put("/decks/catalog.json", Response.json(current));
        release();
        await pending;
        assert.deepEqual(await (await match("/decks/catalog.json")).json(), current);
      }
    }
  }
});

test("first-use publishes only validated fresh discovery, not page definitions", async () => {
  for (const [response, valid] of [[Response.json([]), true],
    [Response.json([{ ...definition, id: "fresh" }]), true],
    [Response.json([{}]), false], [new Response("shell"), false],
    [new Response("down", { status: 503 }), false]]) {
    const cache = memoryCache();
    await cacheDeckForOffline(deck, definitions, cache, async (url, options) => {
      assert.equal(options.cache, "reload");
      return url === "/decks/catalog.json" ? response.clone() : Response.json(manifest);
    });
    const published = await cache.match("/decks/catalog.json");
    assert.equal(!!published, valid);
    if (published) assert.deepEqual(await published.json(), await response.clone().json());
    else assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  }
});

test("cardback metadata is required for first-use caching and current or legacy readiness", async () => {
  for (const cardback of [undefined, null, "", " \t", 7, {}]) {
    const invalid = [{ ...definition, cardback }];
    const cold = memoryCache();
    await assert.rejects(cacheDeckForOffline(deck, invalid, cold, fetchManifest), /metadata/);
    assert.equal(cold.entries.size, 0);
    for (const key of ["/decks/catalog.json", "/api/decks"]) {
      const cache = memoryCache();
      await prepare(cache);
      cache.entries.delete("/decks/catalog.json");
      await cache.put(key, Response.json(invalid));
      assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
      if (key === "/api/decks") assert.equal(await cache.match("/decks/catalog.json"), undefined);
    }
  }
});

test("every asset is required, not just the first card or back", async () => {
  for (const missing of requiredUrls) {
    const cache = memoryCache();
    await prepare(cache);
    cache.entries.delete(missing);
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0, missing);
  }
});

test("recaching downloads a card added to the manifest after the page loaded", async () => {
  const cache = memoryCache();
  const updated = { cards: [...manifest.cards, { filename: "three.jpg" }] };
  await cacheDeckForOffline(deck, definitions, cache, async (url) =>
    Response.json(url === "/decks/catalog.json" ? definitions : updated));
  assert.ok(cache.entries.has("/decks/custom/three.jpg"));
  assert.deepEqual([...await findCachedDeckIds([deck], cache)], ["custom"]);
  cache.entries.delete("/decks/custom/three.jpg");
  assert.equal((await findCachedDeckIds([deck], cache)).size, 0, "readiness checks cached manifest, not old deck.cards");
});

test("an older complete offline manifest does not advertise newly loaded cards as ready", async () => {
  const cache = memoryCache();
  await prepare(cache);
  const currentDeck = { ...deck, cards: [...deck.cards, { imagePath: "/decks/custom/three.jpg" }] };
  assert.equal((await findCachedDeckIds([currentDeck], cache)).size, 0);
});

test("eviction and unavailable caches never retain stale ready flags", async () => {
  const cache = memoryCache();
  await prepare(cache);
  cache.entries.clear();
  assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  assert.equal((await findCachedDeckIds([deck], null)).size, 0);
  assert.equal((await findCachedDeckIds([deck], { open() { throw new Error("denied"); } })).size, 0);
});

test("malformed or mismatched discovery cannot claim a deck is ready", async () => {
  for (const body of ["not json", "{}", "[]", JSON.stringify([{ id: "custom", manifestPath: "/other.json" }])]) {
    const cache = memoryCache();
    await prepare(cache);
    cache.entries.set("/decks/catalog.json", new Response(body));
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  }
});

test("failed downloads do not advertise successful offline caching", async () => {
  const cache = memoryCache();
  cache.addAll = async () => { throw new Error("missing card"); };
  await assert.rejects(prepare(cache), /missing card/);
  assert.equal(cache.entries.has("/decks/catalog.json"), false);
});

test("unavailable, malformed, and unsafe manifests are rejected", async () => {
  for (const response of [new Response("missing", { status: 404 }), new Response("not json"), Response.json({}), Response.json([{ filename: "../escape.jpg" }])]) {
    const cache = memoryCache();
    await assert.rejects(cacheDeckForOffline(deck, definitions, cache, async () => response.clone()));
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  }
});

test("corrupt cached manifest is not ready", async () => {
  const cache = memoryCache();
  await prepare(cache);
  cache.entries.set(deck.manifestPath, new Response("not json"));
  assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
});

test("synthetic fallback decks cannot be marked ready for offline use", async () => {
  await assert.rejects(cacheDeckForOffline({ id: "fallback", cards: [] }, [], memoryCache(), fetchManifest), /metadata/);
});

test("readiness reads legacy discovery without copying it to the current catalog", async () => {
  for (const current of [undefined, new Response("<html>shell</html>"), Response.json([{}]), Response.json({})]) {
    const cache = memoryCache();
    await prepare(cache);
    cache.entries.delete("/decks/catalog.json");
    if (current) cache.entries.set("/decks/catalog.json", current);
    await cache.put("/api/decks", Response.json(definitions));
    assert.deepEqual([...await findCachedDeckIds([deck], cache)], ["custom"]);
    const retained = await cache.match("/decks/catalog.json");
    assert.equal(await retained?.text(), await current?.clone().text());
  }
});

test("valid empty or different current catalog wins over cached legacy decks", async () => {
  for (const current of [[], [{ ...definition, id: "other" }]]) {
    const cache = memoryCache();
    await prepare(cache);
    await cache.put("/api/decks", Response.json(definitions));
    await cache.put("/decks/catalog.json", Response.json(current));
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
    assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), current);
  }
});

test("invalid legacy data and unavailable writes preserve readiness safeguards", async () => {
  for (const [legacy, expected] of [
    [new Response("not json"), false], [Response.json([{}]), false],
    [Response.json([]), false], [Response.json(definitions), true],
  ]) {
    const cache = memoryCache();
    await prepare(cache);
    cache.entries.delete("/decks/catalog.json");
    await cache.put("/api/decks", legacy);
    cache.put = async () => { throw new Error("quota"); };
    assert.equal((await findCachedDeckIds([deck], cache)).has("custom"), expected);
    cache.entries.delete(deck.cardback);
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  }
});
