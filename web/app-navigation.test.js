import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { parseRoute } from "./app-core.js";
import { createReadingDraft } from "./reading-draft.js";

// Exercise the entry point's route handling and real bootstrap event bindings
// without browser I/O.
const source = readFileSync(new URL("./app.js", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, "")
  .replace(/\nbootstrap\(\);\s*$/, "\n");

async function newReadingPage({ cacheDeckForOffline = async () => {}, duringLoading } = {}) {
  const document = { activeElement: null, body: { classList: { toggle() {} } } };
  const header = { focus() { document.activeElement = this; } };
  let question;
  let markup = "";
  const app = {
    get innerHTML() { return markup; },
    set innerHTML(value) {
      if (document.activeElement === question) document.activeElement = document.body;
      markup = value;
      const node = { focus() { if (question === this) document.activeElement = this; } };
      question = window.location.pathname === "/new" ? node : null;
    },
  };
  document.getElementById = (id) => ({ app, question, header })[id] ?? null;
  const listeners = new Map();
  const window = {
    location: { pathname: "/new" }, scrollY: 0, scrollTo() {},
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  const context = createContext({
    navigator: { onLine: true },
    parseRoute,
    createReadingDraft,
    findCachedDeckIds: async () => new Set(),
    cacheDeckForOffline,
    clampCardCount: Number,
    normalizeStoredReadings: (readings) => readings,
    document,
    window,
    requestAnimationFrame(callback) { callback(); },
  });
  runInContext(source, context);
  const run = (js) => runInContext(js, context);
  run(`
    renderNew = () => appState.draft.question;
    renderHome = () => "Home";
    bindNew = () => {};
    bindHome = () => {};
    bindHeaderNavigation = () => {};
    syncHeaderNavigation = () => {};
    queueResponsiveStripSync = () => {};
    storage.saveCachedDecks = () => {};
    loadDecks = async () => { appState.decks = [{ id: "deck" }]; };
  `);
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
  run(`
    Object.assign(appState.draft, {
      question: "Keep this question", deckId: "deck", cardCount: 5,
      selectionMode: "choose", chosenCardIds: ["three", "one"],
      gallerySearch: "Keep search", drawnCards: ["existing"],
      revealed: { existing: true }, interpretationText: "Keep interpretation",
      interpretationDirty: true,
    });
  `);
  const draft = () => JSON.parse(run("JSON.stringify(appState.draft)"));
  return { app, run, draft, window, listeners, document, header };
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
    finishCache();
    await caching;
  }
  assert.equal(h.run('appState.deckCacheStatus.deck'), "cached");
  assert.equal(h.run('appState.cachedDeckIds.has("deck")'), true);
  assert.deepEqual(h.draft(), before);
});

test("fresh New Reading resets setup and runtime while retaining deck/count", async () => {
  const h = await newReadingPage();
  const before = h.draft();
  h.run("renderCurrentRoute()");
  assert.equal(h.app.innerHTML, "");
  assert.deepEqual(h.draft(), freshDraft(before));
  assert.equal(h.document.activeElement, h.document.getElementById("question"));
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
