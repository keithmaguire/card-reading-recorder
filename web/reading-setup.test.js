import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import * as core from "./app-core.js";
import {
  createReadingDraft,
  changeSelectionMode,
  changeDraftDeck,
  changeDraftCount,
} from "./reading-draft.js";

const source = readFileSync(new URL("./app.js", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, "")
  .replace(/\nbootstrap\(\);\s*$/, "\n");

// A small DOM adapter parses the actual setup markup and dispatches its real
// listeners. No setup rendering or binding functions are replaced.
function setup({ cache = async () => {} } = {}) {
  let elements = [];
  let markup = "";
  const calls = { cache: 0, draw: 0, routes: [] };
  const app = {
    set innerHTML(html) {
      markup = html;
      elements = [...html.matchAll(/<(div|button|textarea)\b([^>]*)>/g)].map(([, tag, raw]) => {
        const attrs = Object.fromEntries([...raw.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
        const classes = new Set((attrs.class || "").split(/\s+/));
        const listeners = new Map();
        const paragraph = { textContent: "" };
        return {
          tag, value: "", disabled: /\bdisabled\b/.test(raw), textContent: "",
          classList: {
            contains: (name) => classes.has(name),
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
            toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
          },
          getAttribute: (name) => attrs[name],
          setAttribute: (name, value) => { attrs[name] = value; },
          removeAttribute: (name) => { delete attrs[name]; },
          addEventListener: (name, fn) => { listeners.set(name, fn); },
          async emit(name, event = {}) { return listeners.get(name)?.({ target: this, preventDefault() {}, ...event }); },
          querySelector: () => paragraph,
          blur() {},
        };
      });
      const question = elements.find((el) => el.getAttribute("id") === "question");
      question.value = runInContext("appState.draft.question", context);
    },
    get innerHTML() { return markup; },
  };
  const document = {
    getElementById: (id) => id === "app" ? app : elements.find((el) => el.getAttribute("id") === id),
    querySelectorAll: (selector) => elements.filter((el) => el.classList.contains(selector.slice(1))),
    querySelector: (selector) => document.querySelectorAll(selector)[0],
    body: { classList: { toggle() {} } },
  };
  const context = createContext({
    ...core, createReadingDraft, changeSelectionMode, changeDraftDeck, changeDraftCount, document,
    navigator: { onLine: true },
    window: { location: { pathname: "/new" }, scrollY: 0, scrollTo() {} },
    requestAnimationFrame(fn) { fn(); },
    renderDeckTile: (deck, { selected }) => `<button type="button" class="deck-tile${selected ? " selected" : ""}" data-deck-id="${deck.id}" aria-pressed="${selected}"></button>`,
    cache: async () => { calls.cache++; await cache(); },
    recordDraw: () => { calls.draw++; return [{ id: "card" }]; },
    recordNavigation: (route) => calls.routes.push(route),
  });
  runInContext(source, context);
  runInContext(`
    renderPagePanel = ({ body }) => body;
    syncHeaderNavigation = () => {};
    queueResponsiveStripSync = () => {};
    cacheDeckAssets = cache;
    drawCards = recordDraw;
    navigate = recordNavigation;
    closeSharedViewer = () => {};
    buildInterpretationDraft = () => "interpretation";
    appState.decks = [{ id: "deck", cards: [] }, { id: "other-deck", cards: [] }];
  `, context);
  const run = (js) => runInContext(js, context);
  const rerender = () => run("renderCurrentRoute(true)");
  rerender();
  const get = (id) => document.getElementById(id);
  const mode = (value) => document.querySelectorAll(".mode-btn").find((el) => el.getAttribute("data-selection-mode") === value);
  const input = async (value) => { get("question").value = value; await get("question").emit("input"); };
  const ready = async () => { await input("My question"); await document.querySelectorAll(".deck-tile")[0].emit("click"); };
  return { run, rerender, get, mode, input, ready, calls, app, document };
}

function visible(h, id) {
  return !h.get(`home-step-${id}`).classList.contains("step-hidden");
}

function selection(h) {
  return h.run("JSON.stringify([appState.draft.question, appState.draft.deckId, appState.draft.cardCount])");
}

test("question-first disclosure updates on typing, whitespace and restoration without selection loss", async () => {
  const h = setup();
  assert.equal(h.run("appState.draft.selectionMode"), "random");
  for (const id of ["deck", "count", "mode", "chosen", "draw"]) assert.equal(visible(h, id), false);
  await h.input("A question");
  assert.equal(visible(h, "deck"), true);
  assert.equal(visible(h, "mode"), false);
  await h.document.querySelectorAll(".deck-tile")[0].emit("click");
  assert.equal(visible(h, "count"), true);
  assert.equal(visible(h, "mode"), true);
  assert.equal(visible(h, "draw"), true);
  await h.mode("choose").emit("click");
  assert.equal(visible(h, "chosen"), true);
  await h.input(" \n ");
  for (const id of ["deck", "count", "mode", "chosen", "draw"]) assert.equal(visible(h, id), false);
  await h.input("Restored");
  assert.equal(h.run("appState.draft.deckId"), "deck");
  assert.equal(h.run("appState.draft.selectionMode"), "choose");
  assert.equal(visible(h, "chosen"), true);
  assert.equal(h.get("start-draw").disabled, true);
});

test("mode buttons update immediately, preserve setup/runtime fields, and only switches clear choices", async () => {
  const h = setup();
  await h.ready();
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  h.run('appState.draft.drawnCards = ["existing"]; appState.draft.chosenCardIds = ["one"]; appState.draft.gallerySearch = "Keep search"');
  const before = selection(h);
  await h.mode("random").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 1);
  await h.mode("choose").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 0);
  assert.equal(selection(h), before);
  assert.equal(h.run("appState.draft.drawnCards[0]"), "existing");
  assert.equal(h.run("appState.draft.gallerySearch"), "Keep search");
  assert.equal(h.mode("choose").getAttribute("aria-pressed"), "true");
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "false");
  assert.equal(h.mode("choose").classList.contains("selected"), true);
  assert.equal(h.mode("choose").getAttribute("type"), "button");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(h.get("start-draw").textContent, "Start reading");
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "home-step-chosen");
  assert.match(h.get("home-step-chosen").querySelector("p").textContent, /Choose 5 cards.*not available yet/);
  h.run('appState.draft.chosenCardIds = ["two"]');
  await h.mode("choose").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 1);
  h.rerender();
  assert.equal(selection(h), before);
  assert.equal(h.mode("choose").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(visible(h, "chosen"), true);
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "home-step-chosen");
  assert.match(h.app.innerHTML, /Card selection is not available yet/);
  await h.mode("random").emit("click");
  assert.equal(selection(h), before);
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 0);
  assert.equal(h.run("appState.draft.gallerySearch"), "Keep search");
  assert.equal(h.get("start-draw").disabled, false);
  assert.equal(h.get("start-draw").textContent, "Draw cards");
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), undefined);
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "true");
  assert.equal(visible(h, "chosen"), false);
  h.rerender();
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, false);

  await h.mode("choose").emit("click");
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  assert.equal(visible(h, "chosen"), true);
  assert.match(h.get("home-step-chosen").querySelector("p").textContent, /Choose 3 cards.*not available yet/);
  assert.equal(h.get("start-draw").disabled, true);
});

function populateDraft(h) {
  h.run(`
    Object.assign(appState.draft, {
      question: "Keep this question", deckId: "deck", cardCount: 3,
      selectionMode: "choose", chosenCardIds: ["three", "one", "two"],
      gallerySearch: "Keep search", drawnCards: ["existing"],
      revealed: { existing: true }, interpretationText: "Keep interpretation",
      interpretationDirty: true,
    });
  `);
  h.rerender();
}

function draft(h) {
  return JSON.parse(h.run("JSON.stringify(appState.draft)"));
}

test("mode transitions preserve every unrelated field and same-mode clicks retain the draft", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  for (const mode of ["choose", "random", "choose"]) {
    h.run("globalThis.previousDraft = appState.draft");
    const sameMode = draft(h).selectionMode === mode;
    const expected = sameMode ? draft(h) : { ...before, selectionMode: mode, chosenCardIds: [] };
    await h.mode(mode).emit("click");
    assert.equal(h.run("appState.draft === previousDraft"), sameMode);
    assert.deepEqual(draft(h), expected);
  }
});

test("deck changes clear only choices/search and same-deck clicks retain the draft", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await h.document.querySelectorAll(".deck-tile")[0].emit("click");
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.deepEqual(draft(h), before);

  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  assert.equal(h.run("appState.draft === previousDraft"), false);
  assert.deepEqual(draft(h), {
    ...before, deckId: "other-deck", chosenCardIds: [], gallerySearch: "",
  });
  assert.equal(h.document.querySelectorAll(".deck-tile")[1].getAttribute("aria-pressed"), "true");
  assert.equal(h.document.querySelectorAll(".deck-tile")[0].getAttribute("aria-pressed"), "false");
});

test("count increases and decreases retain ordered choices/search and unrelated fields", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  for (const count of [3, 5, 2, 2]) {
    h.run("globalThis.previousDraft = appState.draft");
    const sameCount = draft(h).cardCount === count;
    await h.document.querySelectorAll(".count-btn")[count - 1].emit("click");
    assert.equal(h.run("appState.draft === previousDraft"), sameCount);
    assert.deepEqual(draft(h), { ...before, cardCount: count });
    assert.equal(h.document.querySelectorAll(".count-btn")[count - 1].getAttribute("aria-pressed"), "true");
    assert.equal(h.get("start-draw").disabled, true);
  }
  h.rerender();
  assert.deepEqual(draft(h), { ...before, cardCount: 2 });
});

test("Choose mode blocks both start button dispatch and Enter without caching or drawing", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  await h.get("start-draw").emit("click"); // even a synthetic event bypassing disabled
  await h.get("question").emit("keydown", { key: "Enter" });
  assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
});

test("Random to Choose while caching cannot draw after a preserving rerender", async () => {
  let finish;
  const h = setup({ cache: () => new Promise((resolve) => { finish = resolve; }) });
  await h.ready();
  const pending = h.get("start-draw").emit("click");
  assert.equal(h.calls.cache, 1);
  h.rerender();
  await h.mode("choose").emit("click");
  finish();
  await pending;
  assert.equal(h.calls.draw, 0);
  assert.deepEqual(h.calls.routes, []);
});

for (const entry of ["button", "Enter"]) {
  test(`Random draw still succeeds via ${entry}`, async () => {
    const h = setup();
    await h.ready();
    if (entry === "button") await h.get("start-draw").emit("click");
    else {
      await h.get("question").emit("keydown", { key: "Enter" });
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(h.calls.cache, 1);
    assert.equal(h.calls.draw, 1);
    assert.deepEqual(h.calls.routes, [core.APP_ROUTES.DRAW]);
  });
}

test("conditional chosen step reuses the home transition with a reduced-motion override", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  assert.equal(h.get("home-step-chosen").classList.contains("home-step"), true);
  assert.equal(h.get("home-step-chosen").classList.contains("step-revealed"), true);
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
  assert.match(css, /\.home-step\.step-revealed\s*\{\s*animation: stepReveal/);
  assert.match(css, /@media\s*\(prefers-reduced-motion: reduce\)\s*\{\s*\.home-step\.step-revealed\s*\{\s*animation: none;/);
});
