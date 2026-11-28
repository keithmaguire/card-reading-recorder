import { installDeployment } from '../scripts/vm-deployment.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { APP_ROUTES, escapeHtml, parseRoute, normalizeDeckDefinitions } from "./app-core.js";
import { DECK_DISCOVERY_URL } from "./deck-cache.js";
import { createReadingDraft } from "./reading-draft.js";
import { draftSnapshot, validateDraft, createDraftWriter } from "./unfinished-draft.js";
import { createReadingStorage } from "./reading-storage.js";

// Exercise the entry point's route handling and real bootstrap event bindings
// without browser I/O.
const source = readFileSync(new URL("./app.js", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, "")
  .replace(/\nbootstrap\(\);\s*$/, "\n");

test("published static catalog is authoritative, revalidated and needs no API", async () => {
  const calls = [];
  let response = Response.json([{ id: "custom", manifestPath: "/decks/custom/custom.json", basePath: "/decks/custom", cardback: "/decks/custom/cardback.jpg" }]);
  const context = createContext({
    draftSnapshot, validateDraft, createDraftWriter, setTimeout, clearTimeout,
    navigator: { onLine: true }, createReadingStorage, createReadingDraft, normalizeDeckDefinitions, DECK_DISCOVERY_URL,
    fetch: async (url, options) => { calls.push({ url, options }); return response; },
  });
  installDeployment(context);
  runInContext(source, context);
  const load = () => runInContext("fetchDeckDefinitions()", context);
  assert.equal((await load())[0].id, "custom");
  response = Response.json([]);
  assert.deepEqual(await load(), []);
  response = new Response("<!doctype html>App fallback", { headers: { "Content-Type": "text/html" } });
  assert.deepEqual(JSON.parse(JSON.stringify(await load())), []);
  response = new Response("Not found", { status: 404 });
  assert.deepEqual(JSON.parse(JSON.stringify(await load())), []);
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.equal(call.url, "/decks/catalog.json");
    assert.equal(call.options.cache, "no-cache");
  }
});

async function newReadingPage({ cacheDeckForOffline = async () => {}, duringLoading, realHome = false } = {}) {
  const inputListeners = new Map();
  const controls = new Map();
  const stored = new Map();
  const document = { addEventListener(type, listener) { inputListeners.set(type, listener); }, activeElement: null, body: { classList: { toggle() {} } } };
  const header = { focus() { document.activeElement = this; } };
  let question;
  let markup = "";
  const app = {
    get innerHTML() { return markup; },
    set innerHTML(value) {
      if (document.activeElement === question) document.activeElement = document.body;
      markup = value;
      controls.clear();
      for (const match of value.matchAll(/id="([^"]+)"/g)) {
        const handlers = new Map();
        controls.set(match[1], { addEventListener(type, handler) { handlers.set(type, handler); }, click() { handlers.get("click")?.(); } });
      }
      const node = { focus() { if (question === this) document.activeElement = this; } };
      question = window.location.pathname === "/new" ? node : null;
    },
  };
  document.getElementById = (id) => ({ app, question, header })[id] ?? controls.get(id) ?? null;
  const listeners = new Map();
  const window = {
    location: { pathname: "/new" }, scrollY: 0, scrollTo() {},
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  const context = createContext({
    draftSnapshot, validateDraft, createDraftWriter, setTimeout, clearTimeout,
    navigator: { onLine: true },
    createReadingStorage,
    localStorage: { getItem: (key) => stored.get(key) ?? null, setItem(key, value) { stored.set(key, value); } },
    APP_ROUTES, escapeHtml, parseRoute,
    history: { pushState(_state, _title, path) { window.location.pathname = path; } },
    createReadingDraft,
    findCachedDeckIds: async () => new Set(),
    cacheDeckForOffline,
    clampCardCount: Number,
    normalizeStoredReadings: (readings) => readings,
    document,
    window,
    requestAnimationFrame(callback) { callback(); },
  });
  installDeployment(context);
  runInContext(source, context);
  const run = (js) => runInContext(js, context);
  run('const originalRenderHome = renderHome; const originalBindHome = bindHome;');
  run(`
    renderNew = () => appState.draft.question;
    renderHome = () => "Home";
    bindNew = () => {};
    bindHome = () => {};
    bindHeaderNavigation = () => {};
    syncHeaderNavigation = () => {};
    queueResponsiveStripSync = () => {};
    storage.saveCachedDecks = () => ({ ok: true });
    loadDecks = async () => { appState.decks = [{ id: "deck" }]; };
  `);
  if (realHome) run('renderHome = originalRenderHome; bindHome = originalBindHome; closeSharedViewer = () => {};');
  let finishLoading;
  if (duringLoading) {
    context.loading = new Promise((resolve) => { finishLoading = resolve; });
    run('loadDecks = async () => { await loading; appState.decks = [{ id: "deck" }]; };');
  }
  const boot = run("bootstrap()");
  if (duringLoading) {
    duringLoading({ document, header });
    finishLoading();
  }
  await boot;
  if (!realHome) run(`
    Object.assign(appState.draft, {
      question: "Keep this question", deckId: "deck", cardCount: 5,
      selectionMode: "choose", chosenCardIds: ["three", "one"],
      gallerySearch: "Keep search", drawnCards: ["existing"],
      revealed: { existing: true }, interpretationText: "Keep interpretation",
      interpretationDirty: true,
    });
  `);
  const draft = () => JSON.parse(run("JSON.stringify(appState.draft)"));
  return { app, run, draft, window, listeners, inputListeners, stored, document, header };
}

function freshDraft(before) {
  return {
    question: "",
    deckId: before.deckId,
    cardCount: before.cardCount,
    selectionMode: "random",
    chosenCardIds: [],
    gallerySearch: "",
    drawnCards: [],
    revealed: {},
    interpretationText: "",
    interpretationDirty: false,
  };
}

test("bootstrap focuses the question only when startup has no focused control", async () => {
  const idle = await newReadingPage();
  assert.equal(idle.document.activeElement, idle.document.getElementById("question"));
  const busy = await newReadingPage({ duringLoading: ({ header }) => header.focus() });
  assert.equal(busy.document.activeElement, busy.header);
  assert.equal(busy.document.getElementById("question") !== null, true);
  busy.run("renderCurrentRoute()");
  assert.equal(busy.document.activeElement, busy.document.getElementById("question"));
});

test("preserving and network rerenders retain all valid new-reading inputs", async () => {
  const h = await newReadingPage();
  const before = h.draft();
  h.run("renderCurrentRoute(true)");
  assert.equal(h.app.innerHTML, before.question);
  assert.deepEqual(h.draft(), before);
  for (const event of ["offline", "online"]) {
    h.listeners.get(event)({ type: event });
    assert.equal(h.run("appState.network"), event);
    assert.equal(h.app.innerHTML, before.question);
    assert.deepEqual(h.draft(), before);
  }
});

test("cacheDeckAssets preserves all new-reading inputs during caching and completion", { timeout: 2000 }, async () => {
  let signalStarted;
  const started = new Promise((resolve) => { signalStarted = resolve; });
  let finishCache;
  const pendingCache = new Promise((resolve) => { finishCache = resolve; });
  const h = await newReadingPage({
    cacheDeckForOffline: () => {
      signalStarted();
      return pendingCache;
    },
  });
  h.window.caches = {};
  const before = h.draft();
  assert.equal(h.run('appState.cachedDeckIds.has("deck")'), false);
  h.app.innerHTML = "Awaiting cache rerender";
  const caching = h.run('cacheDeckAssets("deck")');
  await started;
  try {
    assert.equal(h.run('appState.deckCacheStatus.deck'), "caching");
    assert.equal(h.app.innerHTML, before.question);
    assert.deepEqual(h.draft(), before);
  } finally {
    // The download fake now exposes complete catalog/assets to readiness checks.
    h.run('findCachedDeckIds = async () => new Set(["deck"])');
    finishCache();
    await caching;
  }
  assert.equal(h.run('appState.deckCacheStatus.deck'), "cached");
  assert.equal(h.run('appState.cachedDeckIds.has("deck")'), true);
  assert.deepEqual(h.draft(), before);
});

test("cache repair without usable catalog cannot claim offline readiness", async () => {
  const h = await newReadingPage();
  h.window.caches = {};
  await h.run('cacheDeckAssets("deck")');
  assert.equal(h.run('appState.deckCacheStatus.deck'), "error");
  assert.equal(h.run('appState.cachedDeckIds.has("deck")'), false);
});

test("fresh New Reading resets setup and runtime while retaining deck/count", async () => {
  const h = await newReadingPage();
  const before = h.draft();
  h.run("renderCurrentRoute()");
  assert.equal(h.app.innerHTML, "");
  assert.deepEqual(h.draft(), freshDraft(before));
  assert.equal(h.document.activeElement, h.document.getElementById("question"));
});

test("Back before draft debounce renders Resume and restores the edited question", async () => {
  const h = await newReadingPage({ realHome: true });
  h.window.location.pathname = "/";
  h.run("renderCurrentRoute()");
  assert.doesNotMatch(h.app.innerHTML, /id="(?:resume|discard)-draft"/);
  h.document.getElementById("tile-new").click();
  h.run('appState.draft.question = "Question typed just before Back";');
  h.inputListeners.get("input")({ type: "input" });
  assert.equal(h.run("unfinished"), null, "debounced draft has not been written yet");
  h.window.location.pathname = "/";
  h.listeners.get("popstate")({ type: "popstate", state: {} });
  assert.match(h.app.innerHTML, /id="resume-draft"/);
  assert.match(h.app.innerHTML, /id="discard-draft"/);
  assert.equal(h.run("storage.loadDraft().value.question"), "Question typed just before Back");
  h.document.getElementById("resume-draft").click();
  assert.equal(h.window.location.pathname, "/new");
  assert.equal(h.app.innerHTML, "Question typed just before Back");
  assert.equal(h.draft().question, "Question typed just before Back");
});

test("popstate entry from another page starts a fresh New Reading", async () => {
  const h = await newReadingPage();
  const before = h.draft();
  h.window.location.pathname = "/";
  h.run("renderCurrentRoute()");
  assert.equal(h.app.innerHTML, "Home");
  assert.notEqual(h.document.activeElement, h.document.getElementById("question"));
  h.window.location.pathname = "/new";
  h.listeners.get("popstate")({ type: "popstate", state: {} });
  assert.equal(h.app.innerHTML, "");
  assert.deepEqual(h.draft(), freshDraft(before));
  assert.equal(h.document.activeElement, h.document.getElementById("question"));
});
