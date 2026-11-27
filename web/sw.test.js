import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { cacheDeckForOffline } from "./deck-cache.js";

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
    "card-reader-app-shell-v13",
    "card-reader-app-shell-v14",
    "card-reader-app-shell-v15",
    "card-reader-app-shell-v16",
    "card-reader-app-shell-v17",
    "card-reader-app-shell-v18",
    "card-reader-app-shell-v19",
    "card-reader-app-shell-v20",
    "card-reader-app-shell-v21",
    "card-reader-app-shell-v22",
    "card-reader-app-shell-v23",
    "card-reader-app-shell-v24",
    "card-reader-app-shell-v25",
    "card-reader-app-shell-v26",
    "card-reader-app-shell-v30",
    "card-reader-deck-assets-v1",
    "card-reader-deck-assets-v2",
    "app-shell-v1",
    "app-shell-v2",
    "app-shell-v3",
    "deck-assets-v1",
    "deck-assets-v2",
  ];
  const preserved = [
    "card-reader-app-shell-v31",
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
    cacheNames: ["card-reader-app-shell-v31", "card-reader-deck-assets-v3", "unrelated"],
  });

  await harness.dispatch("activate");

  assert.deepEqual(harness.deletedCaches, []);
  assert.equal(harness.remainingCaches.size, 3);
  assert.deepEqual(harness.operations, ["claim"]);
});

// Request's constructor cannot set mode: "navigate"; model the browser event.
function navigationRequest() {
  return { url: "https://card-reader.test/", method: "GET", mode: "navigate" };
}

test("offline navigation selects the cached root, not the redirected index response", async () => {
  const root = new Response("root shell");
  const index = new Response("redirected index shell");
  // Model CacheStorage metadata; only a real browser can prove redirect acceptance.
  Object.defineProperties(index, {
    redirected: { value: true },
    url: { value: "https://card-reader.test/" },
  });
  const entries = new Map([["/", root], ["/index.html", index]]);
  const matches = [];
  const request = navigationRequest();
  const harness = createServiceWorkerHarness({
    fetch: async (actual) => {
      assert.equal(actual, request);
      throw new TypeError("Failed to fetch");
    },
    caches: { async match(key) { matches.push(key); return entries.get(key); } },
  });

  const response = await harness.dispatch("fetch", { request });

  assert.equal(index.redirected, true);
  assert.equal(response, root);
  assert.equal(response.redirected, false);
  assert.deepEqual(matches, ["/"]);
  assert.equal(await response.text(), "root shell");
});

test("navigation uses a successful network response before the cached shell", async () => {
  const network = new Response("online shell");
  const request = navigationRequest();
  const harness = createServiceWorkerHarness({
    fetch: async (actual) => { assert.equal(actual, request); return network; },
    caches: { async match() { assert.fail("successful navigation must not read the cache"); } },
  });

  assert.equal(await harness.dispatch("fetch", { request }), network);
});

test("offline navigation with a cold cache does not fabricate a valid shell", async () => {
  const matches = [];
  const harness = createServiceWorkerHarness({
    fetch: async () => { throw new TypeError("Failed to fetch"); },
    caches: { async match(key) { matches.push(key); return undefined; } },
  });

  assert.equal(await harness.dispatch("fetch", { request: navigationRequest() }), undefined);
  assert.deepEqual(matches, ["/"]);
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
    request(path = "/decks/catalog.json") {
      return harness.dispatch("fetch", {
        request: new Request(`https://card-reader.test${path}`),
      });
    },
  };
}

const shellOrigin = "https://card-reader.test";

// A small lexer skips inert text but scans executable template interpolations.
// No application code is executed by this audit.
function moduleTokens(source) {
  const tokens = [];
  let index = 0;
  const parentheses = [];
  function scan(interpolation = false) {
    let braces = 0;
    while (index < source.length) {
      if (interpolation && source[index] === "}" && braces === 0) {
        index++;
        return;
      }
      const rest = source.slice(index);
      const ignored = rest.match(/^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/);
      if (ignored) {
        index += ignored[0].length;
        continue;
      }
      const quote = source[index];
      if (quote === "`") {
        tokens.push({ kind: "template", value: "template" });
        index++;
        while (index < source.length && source[index] !== "`") {
          if (source[index] === "\\") index += 2;
          else if (source.slice(index, index + 2) === "${") {
            index += 2;
            tokens.push({ kind: "punctuation", value: "{" });
            scan(true);
            tokens.push({ kind: "punctuation", value: "}" });
          } else index++;
        }
        assert.ok(index < source.length, "Unterminated JavaScript template");
        index++;
        tokens.push({ kind: "template", value: "template" });
        continue;
      }
      if (quote === '"' || quote === "'") {
        let value = "";
        index++;
        while (index < source.length && source[index] !== quote) {
          if (source[index] === "\\") {
            index++;
            // URL specifiers in this application use literal paths. Fail closed
            // rather than silently interpreting escaped module specifiers wrongly.
            value += `\\${source[index++]}`;
          } else {
            value += source[index++];
          }
        }
        assert.ok(index < source.length, "Unterminated JavaScript string");
        index++;
        tokens.push({ kind: "string", value });
        continue;
      }
      const previous = tokens.at(-1)?.value;
      if (quote === "/" && (
        !previous || tokens.at(-1)?.controlClose ||
        /^(?:[=(:,;!&|?{\[]|return|throw|case|=>)$/.test(previous)
      )) {
        // Slash in expression-start position is a regex, not division.
        index++;
        let inClass = false;
        while (index < source.length) {
          const char = source[index++];
          if (char === "\\") index++;
          else if (char === "[") inClass = true;
          else if (char === "]") inClass = false;
          else if (char === "/" && !inClass) break;
        }
        while (/[a-z]/i.test(source[index] || "") && index < source.length) index++;
        tokens.push({ kind: "regex", value: "regex" });
        continue;
      }
      const word = rest.match(/^[\w$]+/);
      const value = word ? word[0] : rest.match(/^(?:=>|\?\.)/)?.[0] || quote;
      let controlClose = false;
      if (value === "(") parentheses.push(/^(?:if|while|for|with|switch|catch)$/.test(previous));
      if (value === ")") controlClose = parentheses.pop() === true;
      if (value === "{") braces++;
      if (value === "}") braces--;
      tokens.push({ kind: word ? "word" : "punctuation", value, controlClose });
      index += value.length;
    }
    assert.ok(!interpolation, "Unterminated JavaScript template interpolation");
  }
  scan();
  return tokens;
}

function moduleDependencies(source) {
  const tokens = moduleTokens(source);
  const dependencies = [];
  const add = (token) => {
    assert.ok(!token.value.includes("\\"), `Escaped module specifier unsupported: ${token.value}`);
    dependencies.push(token.value);
  };
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind !== "word" || !["import", "export"].includes(token.value)) continue;
    if ([".", "?."].includes(tokens[index - 1]?.value)) continue;
    const next = tokens[index + 1];
    if (token.value === "import" && next?.kind === "string") {
      add(next);
    } else if (token.value === "import" && next?.value === "(") {
      assert.ok(
        tokens[index + 2]?.kind === "string" &&
        [")", ","].includes(tokens[index + 3]?.value),
        "Unsupported computed dynamic import: expected a complete literal specifier",
      );
      add(tokens[index + 2]);
    } else if (
      next?.value === "{" || next?.value === "*" ||
      (token.value === "import" && next?.kind === "word")
    ) {
      // Static import/re-export clauses end at their from specifier. Stop at
      // statement boundaries so unrelated later strings cannot become imports.
      for (let cursor = index + 1; cursor < tokens.length; cursor++) {
        if (tokens[cursor].value === ";") break;
        if (
          tokens[cursor].kind === "word" && tokens[cursor].value === "from" &&
          tokens[cursor + 1]?.kind === "string"
        ) {
          add(tokens[cursor + 1]);
          break;
        }
      }
    }
  }
  return dependencies;
}

function runtimeGraph(html, readSource, documentUrl = `${shellOrigin}/index.html`) {
  const expected = new Set();
  const visited = new Set();
  const resolve = (specifier, importer) => {
    const url = new URL(specifier, importer);
    if (url.origin !== new URL(documentUrl).origin) return null;
    url.hash = ""; // Cache matching ignores fragments, but not query strings.
    return url;
  };
  const visit = (specifier, importer) => {
    const url = resolve(specifier, importer);
    if (!url || visited.has(url.href)) return;
    visited.add(url.href);
    expected.add(url.pathname + url.search);
    let source;
    try {
      source = readSource(url);
    } catch (error) {
      throw new Error(`Unreadable local source ${url.href} imported by ${importer}`, { cause: error });
    }
    for (const dependency of moduleDependencies(source)) {
      assert.ok(
        /^(?:[./]|[a-z][a-z\d+.-]*:)/i.test(dependency),
        `Unresolved bare module specifier ${dependency} in ${url.href}`,
      );
      visit(dependency, url.href);
    }
  };
  // Match complete script elements so markup-like strings inside them are not
  // mistaken for HTML entries. Attribute order and quoting are immaterial.
  const tags = html.replace(/<!--[\s\S]*?-->/g, "").matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script\s*>|<link\b([^>]*)>/gi,
  );
  for (const tag of tags) {
    const attributes = new Map();
    const attributePattern = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    for (const match of (tag[1] ?? tag[3]).matchAll(attributePattern)) {
      attributes.set(
        match[1].toLowerCase(),
        (match[2] ?? match[3] ?? match[4] ?? "").replace(/&amp;/g, "&"),
      );
    }
    if (tag[3] !== undefined) {
      if (
        attributes.get("rel")?.toLowerCase().split(/\s+/).includes("stylesheet") &&
        attributes.has("href")
      ) {
        const url = resolve(attributes.get("href"), documentUrl);
        if (url) expected.add(url.pathname + url.search);
      }
    } else {
      const type = (attributes.get("type") || "").toLowerCase();
      if (!["", "module", "text/javascript", "application/javascript"].includes(type)) continue;
      if (attributes.has("src")) visit(attributes.get("src"), documentUrl);
      else if (type === "module") {
        for (const dependency of moduleDependencies(tag[2])) visit(dependency, documentUrl);
      }
    }
  }
  return expected;
}

function assertPrecached(expected, files) {
  const cached = new Set(files.map(cacheKey));
  const missing = [...expected].filter((file) => !cached.has(file));
  assert.deepEqual(missing, [], `Missing precache: ${missing.join(", ")}`);
}

function fixtureGraph(html, sources, documentUrl) {
  return runtimeGraph(html, (url) => {
    assert.ok(Object.hasOwn(sources, url.pathname), `Fixture source absent: ${url.pathname}`);
    return sources[url.pathname];
  }, documentUrl);
}

test("runtime graph handles production import forms, relative URLs, cycles and cache identity", () => {
  const html = `
    <!-- <script src="/ignored.js"></script> -->
    <link href='../shell.css?v=1&amp;theme=dark#top' media="all" rel='alternate stylesheet'>
    <script type="module" src="./main.js?v=2#start"></script>
    <script SRC='../other.js' TYPE='module'></script>
    <script type="module">import './inline.js';</script>
    <script type="application/json" src="/data.json"></script>
    <script src="https://cdn.test/external.js"></script>
    <link rel="stylesheet" href="//cdn.test/external.css">
  `;
  const sources = {
    "/ui/main.js": `
      import {
        value,
      } from '/shared.js';
      import defaultValue, { named as alias } from "../shared.js#again";
      import * as all from './nested/child.js';
      import './side.js';
      export { value as renamed } from '../shared.js';
      export * from './nested/child.js';
      export * as namespace from './side.js';
      import('./lazy.js?mode=1#fragment');
      import('https://cdn.test/remote.js');
    `,
    "/ui/nested/child.js": `import '../main.js?v=2#cycle';`,
    "/shared.js": `export const value = 1;`,
    "/ui/side.js": "",
    "/ui/lazy.js": "",
    "/other.js": `import './shared.js';`,
    "/ui/inline.js": "",
  };
  const graph = fixtureGraph(html, sources, `${shellOrigin}/ui/index.html`);
  assert.deepEqual([...graph].sort(), [
    "/shell.css?v=1&theme=dark", "/ui/main.js?v=2", "/shared.js",
    "/ui/nested/child.js", "/ui/side.js", "/ui/lazy.js?mode=1", "/other.js", "/ui/inline.js",
  ].sort());
  assertPrecached(graph, [...graph].map((path) => `${shellOrigin}${path}#ignored`));
  assert.throws(
    () => assertPrecached(graph, [...graph].map((path) => path.split("?")[0])),
    /Missing precache:.*\?v=1/,
  );
});

test("dependency extraction ignores comments, strings, templates, regexes and import.meta", () => {
  const source = [
    `// import '/comment.js';`,
    `/* export * from '/comment-block.js'; */`,
    `const text = "import '/string.js'";`,
    "const template = `export * from '/template.js'`;",
    String.raw`const regex = /import '\/regex.js'/;`,
    String.raw`const factory = () => /export * from '\/arrow-regex.js'/;`,
    `object?.import('./optional-method.js');`,
    `const escaped = 'it\\'s an import "./escaped.js"';`,
    `const path = import.meta.url;`,
    `object.import('./method.js');`,
    `import './real.js';`,
  ].join("\n");
  assert.deepEqual(moduleDependencies(source), ["./real.js"]);
});

test("template interpolations contribute reachable imports while template text stays inert", () => {
  const graph = fixtureGraph('<script type="module" src="/entry.js"></script>', {
    "/entry.js": [
      "const text = `import('./ghost.js') ${import('./lazy.js')}`;",
      "const nested = `outer ${({ value: `inner ${import('./nested.js')}` }).value}`;",
      String.raw`const escaped = ` + "`" + String.raw`\${import('./escaped-ghost.js')}` + "`;",
    ].join("\n"),
    "/lazy.js": "",
    "/nested.js": "",
  });
  assert.deepEqual([...graph], ["/entry.js", "/lazy.js", "/nested.js"]);
  assertPrecached(graph, [...graph]);
  for (const omitted of ["/lazy.js", "/nested.js"]) {
    assert.throws(
      () => assertPrecached(graph, [...graph].filter((file) => file !== omitted)),
      (error) => {
        assert.match(error.message, /Missing precache:/);
        assert.ok(error.message.includes(omitted));
        return true;
      },
    );
  }
});

test("computed dynamic import arguments fail explicitly instead of auditing a prefix", () => {
  for (const argument of ["'./lazy.js' + '?v=2'", "path", "`./lazy.js`", "'./lazy.js'.trim()"]) {
    assert.throws(
      () => fixtureGraph('<script src="/entry.js"></script>', {
        "/entry.js": `import(${argument});`,
        "/lazy.js": "",
      }),
      /Unsupported computed dynamic import: expected a complete literal specifier/,
      argument,
    );
  }
  assert.deepEqual(moduleDependencies("import('./lazy.js?v=2');"), ["./lazy.js?v=2"]);
});

test("regexes after control conditions stay inert while subsequent imports are found", () => {
  const source = [
    String.raw`if (ready) /import('ghost.js')/.test(value);`,
    String.raw`if (check(value)) /import('nested-ghost.js')/.test(value);`,
    String.raw`while (ready) /import('loop-ghost.js')/.test(value);`,
    `import './real.js';`,
  ].join("\n");
  assert.deepEqual(moduleDependencies(source), ["./real.js"]);
  assert.deepEqual(
    [...fixtureGraph('<script src="/entry.js"></script>', {
      "/entry.js": source,
      "/real.js": "",
    })],
    ["/entry.js", "/real.js"],
  );
});

test("each supported import and re-export form independently contributes a dependency", () => {
  const forms = [
    `import './dependency.js';`,
    `import defaultValue from './dependency.js';`,
    `import {\n value as renamed,\n} from './dependency.js';`,
    `import defaultValue, { value } from './dependency.js';`,
    `import * as namespace from './dependency.js';`,
    `export { value } from './dependency.js';`,
    `export * from './dependency.js';`,
    `export * as namespace from './dependency.js';`,
    `import('./dependency.js');`,
  ];
  for (const source of forms) {
    assert.deepEqual(moduleDependencies(source), ["./dependency.js"], source);
  }
});

test("new HTML entries and transitive modules must both be precached", () => {
  const sources = {
    "/main.js": `import './nested/child.js';`,
    "/nested/child.js": `export { value } from '../new-dependency.js';`,
    "/new-dependency.js": `export const value = 1;`,
    "/second.js": "",
  };
  const initial = fixtureGraph('<script src="/main.js" type="module"></script>', {
    ...sources, "/nested/child.js": "",
  });
  assertPrecached(initial, [...initial]);
  const expanded = fixtureGraph(`
    <script src="/main.js" type="module"></script>
    <script type="module" src="/second.js"></script>
  `, sources);
  assert.throws(() => assertPrecached(expanded, [...initial]), (error) => {
    assert.match(error.message, /Missing precache:/);
    assert.match(error.message, /\/new-dependency\.js/);
    assert.match(error.message, /\/second\.js/);
    return true;
  });
});

test("unreadable reachable sources fail explicitly rather than disappearing from the graph", () => {
  assert.throws(() => fixtureGraph('<script src="/entry.js"></script>', {
    "/entry.js": `import './missing.js';`,
  }), /Unreadable local source https:\/\/card-reader\.test\/missing\.js imported by https:\/\/card-reader\.test\/entry\.js/);
  assert.throws(() => fixtureGraph('<script src="/missing-entry.js"></script>', {}),
    /Unreadable local source.*missing-entry\.js/);
});

test("install precaches imported setup modules for offline fetch and preserves them on activation", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  await harness.storage.open("card-reader-app-shell-v16");
  await harness.storage.open("card-reader-app-shell-v17");
  await harness.storage.open("card-reader-app-shell-v19");
  await harness.storage.open("card-reader-app-shell-v20");
  await harness.storage.open("card-reader-app-shell-v21");
  await harness.storage.open("card-reader-deck-assets-v3");
  await harness.storage.open("unrelated");
  await harness.dispatch("install");
  const modules = runtimeGraph(
    readFileSync(new URL("./index.html", import.meta.url), "utf8"),
    (url) => readFileSync(new URL(`.${url.pathname}`, import.meta.url), "utf8"),
  );
  assertPrecached(modules, harness.shellFiles);
  assert.ok(harness.shellFiles.includes("/"));
  assert.equal(harness.shellFiles.includes("/index.html"), false);
  const missingModule = "/reading-validation.js";
  assert.ok(modules.has(missingModule), "negative control must be reachable");
  assert.throws(
    () => assertPrecached(modules, harness.shellFiles.filter((file) => file !== missingModule)),
    /Missing precache: \/reading-validation\.js/,
  );
  await harness.dispatch("activate");
  assert.equal(harness.stores.has("card-reader-app-shell-v16"), false);
  assert.equal(harness.stores.has("card-reader-app-shell-v17"), false);
  assert.equal(harness.stores.has("card-reader-app-shell-v19"), false);
  assert.equal(harness.stores.has("card-reader-app-shell-v20"), false);
  assert.equal(harness.stores.has("card-reader-app-shell-v21"), false);
  assert.deepEqual(harness.operations, ["claim"]);
  for (const name of ["card-reader-app-shell-v31", "card-reader-deck-assets-v3", "unrelated"]) assert.equal(harness.stores.has(name), true);
  const root = await harness.dispatch("fetch", { request: navigationRequest() });
  assert.equal(await root.text(), "shell:/");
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
  cardback: "/decks/custom/back.jpg",
}];
const invalidCardbackDefinitions = [undefined, null, "", " \t", 7, {}]
  .map((cardback) => [{ ...customDecks[0], cardback }]);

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
    await old.put(customDecks[0].cardback, new Response("old back"));
    await harness.dispatch("install");
    await harness.dispatch("activate");
    assert.equal(harness.stores.has("deck-assets-v2"), false);
    const current = await harness.storage.open("card-reader-deck-assets-v3");
    assert.equal(await current.match("/decks/catalog.json"), undefined);
    assert.deepEqual(await (await current.match("/api/decks")).json(), customDecks);
    assert.equal(fetched.includes("/api/decks"), false);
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
      if (path === "/decks/catalog.json") return Response.json(decks);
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
    await source.put(customDecks[0].cardback, new Response(name));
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
  await current.put("/decks/catalog.json", Response.json(currentDecks));
  await current.put(manifestPath, Response.json(currentManifest));
  await harness.dispatch("install");
  assert.deepEqual(await (await current.match("/decks/catalog.json")).json(), currentDecks);
  assert.deepEqual(await (await current.match(manifestPath)).json(), currentManifest);
  assert.equal(await (await current.match(imagePath)).text(), "card-reader-deck-assets-v10");
  assert.equal(await (await current.match("/decks/custom/current.jpg")).text(), "current");
  assert.deepEqual([...harness.stores.get("card-reader-deck-assets-v3").keys()].sort(),
    ["/api/decks", "/decks/catalog.json", manifestPath, imagePath, customDecks[0].cardback, "/decks/custom/current.jpg"].sort());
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

test("catalog persists query variants and survives offline requests and worker installs", async () => {
  const harness = discoveryHarness({ fetch: async (request, options) => {
    assert.equal(options.cache, "no-cache");
    assert.equal(cacheKey(request), "/decks/catalog.json?refresh=1");
    return Response.json(customDecks);
  } });
  assert.deepEqual(await (await harness.request("/decks/catalog.json?refresh=1")).json(), customDecks);
  assert.deepEqual(harness.writes, [{ name: "card-reader-deck-assets-v3", key: "/decks/catalog.json" }]);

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
    ...invalidCardbackDefinitions.map((definitions) => Response.json(definitions)),
  ];
  for (next of failures) {
    assert.deepEqual(await (await harness.request()).json(), customDecks);
    assert.deepEqual(await harness.context.fetchDeckDefinitionsForCache(), customDecks);
  }
  assert.equal(harness.writes.length, 1);
});

test("catalog migration never requests the API and preserves valid current catalogs including empty", async () => {
  for (const [current, expected] of [
    [undefined, customDecks], [new Response("<html>shell</html>"), customDecks],
    [Response.json([{}]), customDecks], [Response.json([]), []],
    [Response.json(customDecks), customDecks],
  ]) {
    const requested = [];
    const harness = discoveryHarness({ fetch: async (request, options) => {
      requested.push(cacheKey(request));
      assert.equal(options.cache, "no-cache");
      throw new Error("offline");
    } });
    const cache = await seed(harness, "/api/decks", Response.json(customDecks));
    if (current) await cache.put("/decks/catalog.json", current.clone());
    assert.deepEqual(await (await harness.request()).json(), expected);
    assert.equal(await (await cache.match("/decks/catalog.json"))?.text(), await current?.clone().text());
    assert.deepEqual(requested, ["/decks/catalog.json"]);
    assert.ok(await cache.match("/api/decks"), "migration preserves legacy data");
  }
});

test("delayed worker fallback cannot overwrite a concurrent valid or empty publication", { timeout: 3000 }, async () => {
  for (const current of [[], [{ ...customDecks[0], id: "concurrent" }]]) {
    const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
    const cache = await seed(harness, "/api/decks", Response.json(customDecks));
    const entered = deferred(), release = deferred();
    const open = harness.storage.open.bind(harness.storage);
    harness.storage.open = async (name) => {
      const result = await open(name);
      const match = result.match.bind(result);
      result.match = async (key) => {
        const snapshot = await match(key);
        if (cacheKey(key) === "/decks/catalog.json") {
          entered.resolve();
          await release.promise;
        }
        return snapshot;
      };
      return result;
    };
    const pending = harness.request();
    await entered.promise;
    await cache.put("/decks/catalog.json", Response.json(current));
    release.resolve();
    await pending;
    assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), current);
    assert.deepEqual(await (await harness.request()).json(), current);
  }
});

test("delayed old-cache discovery copy never overwrites a newly published catalog", { timeout: 3000 }, async () => {
  for (const key of ["/api/decks", "/decks/catalog.json"]) {
    for (const current of [[], [{ ...customDecks[0], id: "concurrent" }]]) {
      const entered = deferred(), release = deferred();
      const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
      const old = await harness.storage.open("card-reader-deck-assets-v2");
      await old.put(key, Response.json(customDecks));
      await old.put(imagePath, new Response("old image"));
      const cache = await harness.storage.open("card-reader-deck-assets-v3");
      const open = harness.storage.open.bind(harness.storage);
      harness.storage.open = async (name) => {
        const result = await open(name);
        if (name === "card-reader-deck-assets-v2") {
          const match = result.match.bind(result);
          result.match = async (request) => {
            const snapshot = await match(request);
            if (cacheKey(request) === key) {
              entered.resolve();
              await release.promise;
            }
            return snapshot;
          };
        }
        return result;
      };
      const pending = harness.dispatch("install");
      await entered.promise;
      harness.context.fetch = async () => Response.json(current);
      assert.deepEqual(await (await harness.request()).json(), current);
      harness.context.fetch = async () => { throw new Error("offline"); };
      release.resolve();
      await pending;
      await harness.dispatch("activate");
      assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), current);
      assert.equal(await (await cache.match(imagePath)).text(), "old image");
    }
  }
});

test("helper catalog reload crosses worker as network-only and publishes fresh discovery once", async () => {
  const harness = discoveryHarness({ fetch: async (request, options) => {
    assert.equal(options.cache, "no-cache");
    return Response.json(cacheKey(request) === "/decks/catalog.json" ? customDecks : originalManifest);
  } });
  const deck = { ...customDecks[0], cards: [{ imagePath }] };
  const fetcher = (path, options) => harness.dispatch("fetch", {
    request: new Request(new URL(path, "https://card-reader.test"), options),
  });
  await cacheDeckForOffline(deck, customDecks, harness.storage, fetcher);
  const cache = await harness.storage.open("card-reader-deck-assets-v3");
  assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), customDecks);
  assert.equal(harness.writes.filter(({ key }) => key === "/decks/catalog.json").length, 1);
  await cache.put("/api/decks", Response.json(customDecks));
  for (const failure of [new Error("offline"), new Response("shell"), new Response("down", { status: 503 })]) {
    harness.context.fetch = async () => {
      if (failure instanceof Error) throw failure;
      return failure.clone();
    };
    const writes = harness.writes.length;
    if (failure instanceof Error) await assert.rejects(fetcher("/decks/catalog.json", { cache: "reload" }), /offline/);
    else assert.equal(await (await fetcher("/decks/catalog.json", { cache: "reload" })).text(), await failure.clone().text());
    assert.equal(harness.writes.length, writes, "reload must not publish or return cached discovery");
    assert.deepEqual(await (await harness.request()).json(), customDecks, "ordinary requests retain last-good fallback");
  }
});

test("network empty catalog overrides legacy discovery before install prepares assets", async () => {
  const requested = [];
  const harness = discoveryHarness({ fetch: async (request) => {
    requested.push(cacheKey(request));
    return Response.json([]);
  } });
  const cache = await seed(harness, "/api/decks", Response.json(customDecks));
  await cache.put(imagePath, new Response("usable legacy image"));
  await harness.dispatch("install");
  assert.deepEqual(requested, ["/decks/catalog.json"]);
  assert.deepEqual(await (await cache.match("/decks/catalog.json")).json(), []);
  assert.equal(await (await cache.match(imagePath)).text(), "usable legacy image");
});

test("invalid migration-only definitions cannot become a current catalog", async () => {
  for (const legacy of [new Response("<html>shell</html>"), Response.json({}), Response.json([{}]), new Response("down", { status: 503 }),
    ...invalidCardbackDefinitions.map((definitions) => Response.json(definitions))]) {
    const harness = discoveryHarness({ fetch: async (request) => {
      assert.equal(cacheKey(request), "/decks/catalog.json");
      return new Response("<html>shell</html>");
    } });
    const cache = await seed(harness, "/api/decks", legacy);
    assert.equal((await harness.request()).status, 503);
    assert.equal(await cache.match("/decks/catalog.json"), undefined);
  }
});

test("missing or invalid cardbacks cannot migrate from older owned caches or publish manifests", async () => {
  for (const definitions of invalidCardbackDefinitions) {
    for (const key of ["/decks/catalog.json", "/api/decks"]) {
      const harness = discoveryHarness({ fetch: async (request) => {
        const path = cacheKey(request);
        assert.notEqual(path, "/api/decks");
        if (path === manifestPath) return Response.json(originalManifest);
        throw new Error("offline");
      } });
      const old = await harness.storage.open("card-reader-deck-assets-v2");
      await old.put(key, Response.json(definitions));
      await old.put(imagePath, new Response("old image"));
      await harness.dispatch("install");
      const cache = await harness.storage.open("card-reader-deck-assets-v3");
      assert.equal(await cache.match("/decks/catalog.json"), undefined);
      assert.equal(await cache.match("/api/decks"), undefined);
      assert.equal(await (await cache.match(imagePath)).text(), "old image");
      // Invalid metadata already in the active generation cannot authorize
      // manifest publication either, even with all the front images cached.
      await cache.put(key, Response.json(definitions));
      assert.deepEqual(await (await harness.request(manifestPath)).json(), originalManifest);
      assert.equal(await cache.match(manifestPath), undefined);
    }
  }
});

test("older-generation catalog data is validated as catalog, not as a manifest", async () => {
  for (const definitions of [customDecks, []]) {
    const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
    const old = await harness.storage.open("card-reader-deck-assets-v2");
    await old.put("/decks/catalog.json", Response.json(definitions));
    await old.put("/api/decks", Response.json(customDecks));
    await old.put(manifestPath, Response.json(originalManifest));
    await old.put(imagePath, new Response("old custom image"));
    await seed(harness, "/decks/catalog.json", Response.json([{}]));
    await harness.dispatch("install");
    await harness.dispatch("activate");
    assert.deepEqual(await (await harness.request()).json(), definitions);
    assert.equal(harness.stores.has("card-reader-deck-assets-v2"), false);
    const cache = await harness.storage.open("card-reader-deck-assets-v3");
    assert.equal(await (await cache.match(imagePath)).text(), "old custom image");
  }
});

test("empty discovery is valid and suppresses built-in install fallback", async () => {
  const harness = discoveryHarness({ fetch: async () => Response.json([]) });
  assert.deepEqual(await (await harness.request()).json(), []);
  harness.context.fetch = async () => { throw new Error("offline"); };
  assert.deepEqual(await harness.context.fetchDeckDefinitionsForCache(), []);
});

test("cold offline catalog reports unavailable and install invents no decks", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  assert.equal((await harness.request()).status, 503);
  const defs = await harness.context.fetchDeckDefinitionsForCache();
  assert.equal(defs.length, 0);
  assert.equal(harness.writes.length, 0);
});

test("invalid persisted discovery is ignored", async () => {
  const harness = discoveryHarness({ fetch: async () => { throw new Error("offline"); } });
  const cache = await harness.storage.open("card-reader-deck-assets-v3");
  await cache.put("/api/decks", Response.json([{}]));
  assert.equal((await harness.request()).status, 503);
  assert.equal((await harness.context.fetchDeckDefinitionsForCache()).length, 0);
});

test("manifests refresh corrected metadata and use HTTP cache revalidation", async () => {
  const calls = [];
  let manifest = originalManifest;
  const harness = discoveryHarness({ fetch: async (request, options) => {
    calls.push(options);
    return Response.json(manifest);
  } });
  await seed(harness, "/decks/catalog.json", Response.json(customDecks));
  await seed(harness, imagePath, new Response("original image"));
  await seed(harness, "/decks/custom/corrected.jpg", new Response("corrected image"));
  await seed(harness, customDecks[0].cardback, new Response("back"));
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
  const cache = await seed(harness, "/decks/catalog.json", Response.json([deck]));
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
  const cache = await seed(harness, "/decks/catalog.json", Response.json(customDecks));
  await cache.put(manifestPath, Response.json(originalManifest));
  await cache.put(imagePath, new Response("old image"));
  await cache.put("/decks/custom/added.jpg", new Response("added image"));
  await cache.put(customDecks[0].cardback, new Response("back"));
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
    if (path === "/decks/catalog.json") return Response.json([deck]);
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
    if (discovery) await cache.put("/decks/catalog.json", Response.json(discovery));
    await harness.request(manifestPath);
    assert.equal(await cache.match(manifestPath), undefined);
  }
});

test("bundled manifests require catalog metadata and use its asset paths", async () => {
  const path = "/decks/cbd-tarot/cbd-tarot.json";
  const harness = discoveryHarness({ fetch: async () => Response.json(originalManifest) });
  const cache = await seed(harness, "/decks/catalog.json", Response.json([{}]));
  await cache.put("/decks/cbd-tarot/card.jpg", new Response("card"));
  await harness.request(path);
  assert.equal(await cache.match(path), undefined);
  await cache.put("/decks/cbd-tarot/cardback.jpg", new Response("back"));
  await harness.request(path);
  assert.equal(await cache.match(path), undefined);
  await cache.put("/decks/catalog.json", Response.json([{
    id: "cbd-tarot", manifestPath: path, basePath: "/decks/cbd-tarot", cardback: "/decks/cbd-tarot/cardback.jpg",
  }]));
  await harness.request(path);
  assert.deepEqual(await (await cache.match(path)).json(), originalManifest);
  const fresh = [{ filename: "added.jpg" }];
  harness.context.fetch = async () => Response.json(fresh);
  await cache.put("/decks/catalog.json", Response.json([{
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
