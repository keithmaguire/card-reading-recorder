import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import * as core from "./app-core.js";
import { validateReadingSetup } from "./reading-validation.js";
import { renderChosenCards, renderChosenGallery, renderChosenSelection } from "./chosen-cards-ui.js";
import {
  createReadingDraft,
  addChosenCard,
  removeChosenCard,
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
  const calls = { cache: 0, draw: 0, routes: [] };
  // Parse nested setup markup, including real paragraphs and input attributes.
  // Subtree replacement detaches only that subtree; focus and values belong to nodes.
  const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[entity]);
  let document;
  class Element {
    constructor(tag, attrs = {}) {
      this.tag = tag;
      this.attrs = attrs;
      this.children = [];
      this.listeners = new Map();
      this.value = attrs.value || "";
      this.disabled = "disabled" in attrs;
      const classes = new Set((attrs.class || "").split(/\s+/));
      this.classList = {
        contains: (name) => classes.has(name),
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      };
    }
    getAttribute(name) { return this.attrs[name]; }
    setAttribute(name, value) { this.attrs[name] = value; }
    removeAttribute(name) { delete this.attrs[name]; }
    addEventListener(name, fn) {
      if (!this.listeners.has(name)) this.listeners.set(name, []);
      this.listeners.get(name).push(fn);
    }
    async emit(name, event = {}) {
      for (const fn of this.listeners.get(name) || []) await fn({ target: this, preventDefault() {}, ...event });
    }
    focus() { document.activeElement = this; }
    blur() { if (document.activeElement === this) document.activeElement = null; }
    descendants() { return this.children.filter((child) => child instanceof Element).flatMap((child) => [child, ...child.descendants()]); }
    querySelectorAll(selector) {
      return this.descendants().filter((el) => selector.startsWith(".") ? el.classList.contains(selector.slice(1)) : el.tag === selector);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
    get textContent() { return this.children.map((child) => typeof child === "string" ? child : child.textContent).join(""); }
    set textContent(text) { this.children = [text]; }
    get innerHTML() { return this.markup; }
    set innerHTML(html) {
      if (this.descendants().includes(document?.activeElement)) document.activeElement = null;
      this.markup = html;
      this.children = [];
      const stack = [this];
      for (const token of html.match(/<[^>]+>|[^<]+/g) || []) {
        if (token.startsWith("</")) { stack.pop(); continue; }
        if (token.startsWith("<")) {
          const [, tag, raw] = token.match(/^<(\w+)\b([^>]*)>/);
          const attrs = Object.fromEntries([...raw.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], decode(m[2] || "")]));
          const node = new Element(tag, attrs);
          stack.at(-1).children.push(node);
          if (!["input", "img", "br", "hr"].includes(tag)) stack.push(node);
        } else stack.at(-1).children.push(decode(token));
      }
      for (const el of this.descendants()) if (el.tag === "textarea") el.value = el.textContent;
    }
  }
  const app = new Element("main");
  document = {
    activeElement: null,
    getElementById: (id) => id === "app" ? app : app.descendants().find((el) => el.getAttribute("id") === id),
    querySelectorAll: (selector) => app.querySelectorAll(selector),
    querySelector: (selector) => app.querySelector(selector),
    body: { classList: { toggle() {} } },
  };
  const context = createContext({
    ...core, validateReadingSetup, createReadingDraft, changeSelectionMode, changeDraftDeck, changeDraftCount, addChosenCard, removeChosenCard, document,
    renderChosenCards, renderChosenGallery, renderChosenSelection,
    navigator: { onLine: true },
    window: { location: { pathname: "/new" }, scrollY: 0, scrollTo() {} },
    requestAnimationFrame(fn) { fn(); },
    renderDeckTile: (deck, { selected }) => `<button type="button" class="deck-tile${selected ? " selected" : ""}" data-deck-id="${deck.id}" aria-pressed="${selected}"></button>`,
    cache: async () => { calls.cache++; await cache(); },
    realDrawCards: null,
    recordDraw: () => { calls.draw++; return [{ id: "card" }]; },
    recordNavigation: (route) => calls.routes.push(route),
  });
  runInContext(source, context);
  runInContext(`
    renderPagePanel = ({ body }) => body;
    syncHeaderNavigation = () => {};
    queueResponsiveStripSync = () => {};
    cacheDeckAssets = cache;
    realDrawCards = drawCards;
    drawCards = recordDraw;
    navigate = recordNavigation;
    closeSharedViewer = () => {};
    buildInterpretationDraft = () => "interpretation";
    appState.decks = [
      { id: "deck", cards: [
        { id: "one", name: "The Sun", imagePath: "/moon.jpg" },
        { id: "two", name: "The Moon", imagePath: "/sun.jpg" },
        { id: "three", name: "Star", imagePath: "/star.jpg" },
      ] },
      { id: "other-deck", cards: [{ id: "foreign", name: "Sun elsewhere", imagePath: "/foreign.jpg" }] },
    ];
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
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "setup-validation chosen-availability");
  assert.match(h.get("chosen-availability").textContent, /Choose 5 cards.*not available yet/);
  h.run('appState.draft.chosenCardIds = ["two"]');
  await h.mode("choose").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 1);
  h.rerender();
  assert.equal(selection(h), before);
  assert.equal(h.mode("choose").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(visible(h, "chosen"), true);
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "setup-validation chosen-availability");
  assert.match(h.app.innerHTML, /Starting a chosen reading is not available yet/);
  await h.mode("random").emit("click");
  assert.equal(selection(h), before);
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 0);
  assert.equal(h.run("appState.draft.gallerySearch"), "Keep search");
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /too few distinct cards/);
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  assert.equal(h.get("start-draw").disabled, false);
  assert.equal(h.get("start-draw").textContent, "Draw cards");
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "setup-validation");
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "true");
  assert.equal(visible(h, "chosen"), false);
  h.rerender();
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, false);

  await h.mode("choose").emit("click");
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  assert.equal(visible(h, "chosen"), true);
  assert.match(h.get("chosen-availability").textContent, /Choose 3 cards.*not available yet/);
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

test("consecutive gallery inputs preserve controls, focus, exact value and full selection", async () => {
  const h = setup();
  populateDraft(h);
  const search = h.get("chosen-search");
  const summary = h.get("chosen-selection");
  const help = h.get("chosen-gallery-help");
  const count = h.get("chosen-gallery-count");
  const gallery = h.get("chosen-gallery");
  const selectedIds = () => summary.querySelectorAll("li").map((node) => node.getAttribute("data-card-id"));
  const before = draft(h);
  search.focus();
  for (const [query, expected] of [["sUn", ["one"]], ["SUN ", []], ["mOoN", ["two"]], ["one", []], ["sun.jpg", []], ["Sun elsewhere", []], ["", ["one", "two", "three"]]]) {
    search.value = query;
    await search.emit("input");
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.document.activeElement, search);
    assert.equal(search.value, query);
    assert.equal(h.get("chosen-selection"), summary);
    assert.equal(h.get("chosen-gallery-help"), help);
    assert.equal(h.get("chosen-gallery-count"), count);
    assert.equal(h.get("chosen-gallery"), gallery);
    assert.deepEqual(gallery.querySelectorAll("button").map((node) => node.getAttribute("data-choose-card-id")), expected);
    assert.equal(count.textContent, `Showing ${expected.length} of 3 cards.`);
    if (!expected.length) assert.match(gallery.textContent, /No cards match your search/);
    assert.deepEqual(selectedIds(), ["three", "one", "two"]);
    assert.deepEqual(draft(h), { ...before, gallerySearch: query });
  }
  await h.input("Edited question");
  assert.equal(h.get("chosen-search"), search);
  assert.equal(h.get("chosen-selection"), summary);
  assert.equal(count.textContent, "Showing 3 of 3 cards.");
  for (const button of [h.mode("choose"), h.document.querySelectorAll(".deck-tile")[0], h.document.querySelectorAll(".count-btn")[2]]) {
    await button.emit("click");
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.get("chosen-selection"), summary);
  }
  for (const button of gallery.querySelectorAll("button")) await button.emit("click");
  assert.deepEqual(draft(h).chosenCardIds, before.chosenCardIds);
  assert.equal(h.get("start-draw").disabled, true); // complete seeded selection is still unavailable
  assert.match(h.get("chosen-availability").textContent, /already selected.*Remove/);
  await h.get("start-draw").emit("click");
  await h.get("question").emit("keydown", { key: "Enter" });
  assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
});

test("an eligible gallery click replaces the draft and updates ordered selection and pressed positions", async () => {
  const h = setup();
  populateDraft(h);
  h.run('appState.draft.chosenCardIds = ["three", "one"]; appState.draft.gallerySearch = ""');
  h.rerender();
  const before = draft(h);
  const summaryState = () => h.get("chosen-selection").querySelectorAll("li").map((node) => ({
    id: node.getAttribute("data-card-id"), text: node.textContent,
  }));
  const galleryState = () => h.get("chosen-gallery").querySelectorAll("button").map((node) => ({
    id: node.getAttribute("data-choose-card-id"),
    pressed: node.getAttribute("aria-pressed"),
    label: node.getAttribute("aria-label"), text: node.textContent,
  }));
  const summaryBefore = summaryState();
  const galleryBefore = galleryState();
  assert.deepEqual(summaryBefore.map((card) => card.id), ["three", "one"]);
  assert.deepEqual(galleryBefore.map((card) => card.pressed), ["true", "false", "true"]);
  assert.match(h.get("chosen-gallery-help").textContent, /2 of 3 cards selected/);
  const eligible = h.get("chosen-gallery").querySelectorAll("button")
    .find((node) => node.getAttribute("data-choose-card-id") === "two");
  assert.equal(eligible.disabled, false);
  assert.match(eligible.getAttribute("aria-label"), /The Moon — Not selected/);
  h.run("globalThis.previousDraft = appState.draft");
  const previousSnapshot = draft(h);
  await eligible.emit("click");
  assert.deepEqual(JSON.parse(h.run("JSON.stringify(previousDraft)")), previousSnapshot);
  assert.equal(h.run("appState.draft === previousDraft"), false);
  assert.deepEqual(draft(h), { ...before, chosenCardIds: ["three", "one", "two"] });
  assert.deepEqual(summaryState().map((card) => card.id), ["three", "one", "two"]);
  assert.deepEqual(galleryState().map((card) => card.pressed), ["true", "true", "true"]);
  assert.match(galleryState()[1].label, /Selected position 3/);
  assert.match(h.get("chosen-gallery-help").textContent, /3 of 3 cards selected/);
  assert.equal(h.get("start-draw").disabled, true);
  await h.get("start-draw").emit("click");
  await h.get("question").emit("keydown", { key: "Enter" });
  assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
});

function chosenButton(h, id, remove = false) {
  return h.get(remove ? "chosen-selection" : "chosen-gallery").querySelectorAll("button")
    .find((button) => button.getAttribute(remove ? "data-remove-chosen-card-id" : "data-choose-card-id") === id);
}

for (const removed of ["three", "one", "two"]) {
  test(`removing ${removed} compacts every position and re-adds at the end even through filtering`, async () => {
    const h = setup();
    populateDraft(h);
    const before = draft(h);
    const search = h.get("chosen-search");
    search.focus();
    let inputs = 0;
    search.addEventListener("input", () => inputs++);
    search.value = "no results";
    await search.emit("input");
    h.run("globalThis.previousDraft = appState.draft");
    const previousSnapshot = draft(h);
    await chosenButton(h, removed, true).emit("click");
    assert.deepEqual(JSON.parse(h.run("JSON.stringify(previousDraft)")), previousSnapshot);
    const remaining = before.chosenCardIds.filter((id) => id !== removed);
    assert.equal(h.run("appState.draft === previousDraft"), false);
    assert.deepEqual(draft(h), { ...before, gallerySearch: "no results", chosenCardIds: remaining });
    assert.match(h.get("chosen-gallery").textContent, /No cards match/);
    const rows = h.get("chosen-selection").querySelectorAll("li");
    assert.deepEqual(rows.map((row) => row.getAttribute("data-card-id")), remaining);
    rows.forEach((row, index) => assert.match(row.textContent, new RegExp(`Position ${index + 1}:`)));
    search.value = "";
    await search.emit("input");
    assert.equal(chosenButton(h, removed).getAttribute("aria-pressed"), "false");
    await chosenButton(h, removed).emit("click");
    assert.deepEqual(draft(h).chosenCardIds, [...remaining, removed]);
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.document.activeElement, search);
    assert.equal(inputs, 2);
    assert.equal(search.value, "");
  });
}

test("duplicate and capacity feedback leave the draft intact and over-capacity removal stays available", async () => {
  const h = setup();
  populateDraft(h);
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  const search = h.get("chosen-search");
  search.value = "";
  await search.emit("input");
  const before = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "one").emit("click");
  assert.match(h.get("chosen-availability").textContent, /already selected.*Remove/);
  assert.equal(h.get("chosen-availability").getAttribute("role"), "status");
  assert.deepEqual(draft(h), before);
  assert.equal(h.run("appState.draft === previousDraft"), true);
  await chosenButton(h, "three", true).emit("click");
  assert.deepEqual(draft(h).chosenCardIds, ["one", "two"]);
  const over = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "three").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
  assert.deepEqual(draft(h), over);
  assert.equal(h.run("appState.draft === previousDraft"), true);
  await chosenButton(h, "one", true).emit("click");
  await chosenButton(h, "two", true).emit("click");
  assert.deepEqual(draft(h).chosenCardIds, []);
  assert.match(h.get("chosen-selection-empty").textContent, /No cards selected/);
  await chosenButton(h, "three").emit("click");
  assert.deepEqual(draft(h).chosenCardIds, ["three"]);
  const full = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "one").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
  assert.deepEqual(draft(h), full);
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.equal(chosenButton(h, "three", true).disabled, false);
});

test("increasing count after a rejected click retains choices and rebinds capacity-limited selection", async () => {
  const h = setup();
  await h.ready();
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  await h.mode("choose").emit("click");
  await chosenButton(h, "one").emit("click");
  const atOne = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "two").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
  assert.equal(h.get("chosen-availability").getAttribute("role"), "status");
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.deepEqual(draft(h), atOne);
  await h.document.querySelectorAll(".count-btn")[1].emit("click");
  assert.deepEqual(draft(h), { ...atOne, cardCount: 2 });
  await chosenButton(h, "two").emit("click");
  assert.deepEqual(draft(h), { ...atOne, cardCount: 2, chosenCardIds: ["one", "two"] });
  assert.deepEqual(h.get("chosen-selection").querySelectorAll("li").map((row) => row.getAttribute("data-card-id")), ["one", "two"]);
  assert.match(h.get("chosen-gallery-help").textContent, /2 of 2 cards selected/);
  const atTwo = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "three").emit("click");
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.deepEqual(draft(h), atTwo);
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
});

test("a gallery image click selects exactly its containing card", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  const before = draft(h);
  const button = chosenButton(h, "two");
  const image = button.querySelector("img");
  assert.ok(image);
  await button.emit("click", { target: image });
  assert.deepEqual(draft(h), { ...before, chosenCardIds: ["two"] });
  assert.equal(chosenButton(h, "two").getAttribute("aria-pressed"), "true");
  assert.match(chosenButton(h, "two").getAttribute("aria-label"), /Selected position 1/);
  assert.equal(chosenButton(h, "one").getAttribute("aria-pressed"), "false");
  assert.equal(chosenButton(h, "three").getAttribute("aria-pressed"), "false");
  assert.deepEqual(h.get("chosen-selection").querySelectorAll("li").map((row) => row.getAttribute("data-card-id")), ["two"]);
  assert.match(h.get("chosen-gallery-help").textContent, /1 of 3 cards selected/);
});

test("equal names use independent IDs through filtering and setup lifecycle rebindings", async () => {
  const h = setup();
  await h.ready();
  h.run('appState.decks[0].cards[1].name = "The Sun"');
  await h.mode("choose").emit("click");
  const exercise = async (ids) => {
    const search = h.get("chosen-search");
    search.value = "sun";
    await search.emit("input");
    for (const id of ids) await chosenButton(h, id).emit("click");
    assert.deepEqual(draft(h).chosenCardIds, ids);
    for (const id of ids) assert.equal(chosenButton(h, id).getAttribute("aria-pressed"), "true");
    for (const [index, id] of ids.entries()) {
      await chosenButton(h, id, true).emit("click");
      assert.deepEqual(draft(h).chosenCardIds, ids.slice(index + 1));
      assert.equal(chosenButton(h, id).getAttribute("aria-pressed"), "false");
      for (const remaining of ids.slice(index + 1)) {
        assert.equal(chosenButton(h, remaining).getAttribute("aria-pressed"), "true");
        assert.match(chosenButton(h, remaining).getAttribute("aria-label"), /Selected position 1/);
      }
    }
    assert.deepEqual(draft(h).chosenCardIds, []);
    for (const id of ids) assert.equal(chosenButton(h, id).getAttribute("aria-pressed"), "false");
  };
  await exercise(["two", "one"]);
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  await exercise(["one", "two"]);
  h.rerender();
  await exercise(["two", "one"]);
  await h.mode("random").emit("click");
  await h.mode("choose").emit("click");
  await exercise(["one", "two"]);
  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  await exercise(["foreign"]);
});

test("necessary panel rebuilds rebind search and preserve or reset its draft state", async () => {
  const h = setup();
  populateDraft(h);
  const checkReboundSearch = async (expectedIds) => {
    const before = draft(h);
    const summary = h.get("chosen-selection");
    const summaryText = summary.textContent;
    const search = h.get("chosen-search");
    for (const query of ["no matching card name", ""]) {
      search.value = query;
      await search.emit("input");
      assert.deepEqual(draft(h), { ...before, gallerySearch: query });
      assert.equal(h.get("chosen-selection"), summary);
      assert.equal(summary.textContent, summaryText);
      assert.deepEqual(h.get("chosen-gallery").querySelectorAll("button")
        .map((node) => node.getAttribute("data-choose-card-id")), query ? [] : expectedIds);
      assert.equal(h.get("chosen-gallery-count").textContent,
        `Showing ${query ? 0 : expectedIds.length} of ${expectedIds.length} cards.`);
      if (query) assert.match(h.get("chosen-gallery").textContent, /No cards match your search/);
    }
  };
  let search = h.get("chosen-search");
  search.value = "sUn";
  await search.emit("input");
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  assert.notEqual(h.get("chosen-search"), search);
  assert.equal(h.get("chosen-search").value, "sUn");
  assert.match(h.get("chosen-gallery-help").textContent, /3 of 5 cards selected/);
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 3 cards.");
  await checkReboundSearch(["one", "two", "three"]);
  search = h.get("chosen-search");
  search.value = "moon";
  await search.emit("input");
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 3 cards.");
  h.rerender();
  assert.equal(h.get("chosen-search").value, "moon");
  await h.mode("random").emit("click");
  assert.equal(h.get("chosen-search"), undefined);
  await h.mode("choose").emit("click");
  assert.equal(h.get("chosen-search").value, "moon");
  assert.deepEqual(draft(h).chosenCardIds, []);
  await checkReboundSearch(["one", "two", "three"]);
  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  assert.equal(h.get("chosen-search").value, "");
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 1 cards.");
  assert.deepEqual(h.get("chosen-gallery").querySelectorAll("button").map((node) => node.getAttribute("data-choose-card-id")), ["foreign"]);
  await checkReboundSearch(["foreign"]);
  search = h.get("chosen-search");
  search.value = "elseWHERE";
  await search.emit("input");
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 1 cards.");
  h.run("renderCurrentRoute(false)");
  assert.equal(draft(h).gallerySearch, "");
  assert.equal(draft(h).selectionMode, "random");
  await h.mode("choose").emit("click");
  assert.equal(h.get("chosen-search").value, "");
  h.run('appState.draft.deckId = "missing"');
  h.rerender();
  assert.equal(h.get("chosen-search"), undefined);
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("chosen-availability").textContent, /not available yet/);
});

function assertDescriptionsResolve(h) {
  for (const node of h.app.descendants()) {
    for (const id of (node.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean)) {
      assert.ok(h.get(id), `Missing description ${id}`);
    }
  }
}

test("validation guidance remains accessible through corrections and preserving rerenders", async () => {
  const h = setup();
  const assertValidationAccessible = () => {
    const validation = h.get("setup-validation");
    assert.ok(validation);
    assert.equal(validation.getAttribute("role"), "status");
    assert.equal(validation.getAttribute("aria-live"), "polite");
    assert.ok((h.get("start-draw").getAttribute("aria-describedby") || "").split(/\s+/).includes("setup-validation"));
    assertDescriptionsResolve(h);
  };
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /Enter a question.*Select an available deck/);
  assert.equal(h.get("setup-validation").classList.contains("step-hidden"), false);
  assertValidationAccessible();
  await h.ready();
  assert.equal(h.get("setup-validation").textContent, "");
  assertValidationAccessible();
  await h.input("  Preserve <question> & spacing  ");
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /Lower the card count or select another deck/);
  assertValidationAccessible();
  h.rerender();
  assert.equal(h.get("question").value, "  Preserve <question> & spacing  ");
  assert.equal(draft(h).cardCount, 5);
  assertValidationAccessible();
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  await h.mode("choose").emit("click");
  assert.match(h.get("setup-validation").textContent, /Choose exactly/);
  assertValidationAccessible();
  for (const id of ["one", "two", "three"]) await chosenButton(h, id).emit("click");
  assert.equal(h.get("setup-validation").textContent, "");
  assert.equal(h.run("validateReadingSetup(appState.draft, appState.decks).valid"), true);
  h.rerender();
  assert.deepEqual(draft(h).chosenCardIds, ["one", "two", "three"]);
  assertValidationAccessible();
  await h.get("chosen-selection").querySelectorAll("button")[0].emit("click");
  assert.match(h.get("setup-validation").textContent, /Too few cards/);
  assertValidationAccessible();
  await h.mode("random").emit("click");
  assert.equal(h.get("setup-validation").textContent, "");
  assert.equal(h.get("start-draw").disabled, false);
  assertValidationAccessible();
});

test("invalid current drafts reject synthetic button and Enter before caching", async () => {
  for (const mutation of [
    'question = "   "', 'deckId = "missing"', 'cardCount = 0',
    'cardCount = 8', 'cardCount = 1.5', 'cardCount = 5', 'selectionMode = "invalid"',
  ]) {
    for (const action of ["click", "Enter"]) {
      const h = setup();
      await h.ready();
      h.run(`appState.draft.${mutation}`);
      h.rerender();
      const before = draft(h);
      assert.equal(h.get("start-draw").disabled, true, mutation);
      if (action === "click") await h.get("start-draw").emit("click");
      else await h.get("question").emit("keydown", { key: "Enter" });
      assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
      assert.deepEqual(draft(h), before);
      assertDescriptionsResolve(h);
    }
  }
});

test("Random revalidates the current draft after deferred cache progress rerenders", async () => {
  for (const mutation of [
    'question = "   "', 'deckId = "missing"', 'cardCount = 0',
    'cardCount = 5', 'selectionMode = "choose"',
    'cardCount = 3; appState.decks[0].cards = appState.decks[0].cards.slice(0, 1)',
  ]) {
    let release;
    const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
    await h.ready();
    const pending = h.get("start-draw").emit("click");
    assert.equal(h.calls.cache, 1);
    h.rerender(); // Faithfully trigger the preserving route render used by cache progress.
    assert.equal(h.get("question").value, "My question");
    assert.equal(draft(h).deckId, "deck");
    assert.equal(draft(h).cardCount, 3);
    h.run(`appState.draft.${mutation}`);
    h.rerender();
    const before = draft(h);
    release();
    await pending;
    assert.equal(h.calls.draw, 0, mutation);
    assert.deepEqual(h.calls.routes, []);
    assert.deepEqual(draft(h), before);
    assertDescriptionsResolve(h);
  }
});

test("Random uses the new question after cache rerender and samples distinct identities", async () => {
  let release;
  const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
  await h.ready();
  h.run(`
    appState.decks[0].cards.push({ ...appState.decks[0].cards[0] });
    appState.draft.chosenCardIds = ["one"];
    drawCards = realDrawCards;
  `);
  const pending = h.get("start-draw").emit("click");
  h.rerender();
  await h.input("Updated during cache");
  release();
  await pending;
  const after = draft(h);
  assert.equal(after.question, "Updated during cache");
  assert.equal(after.drawnCards.length, 3);
  assert.equal(new Set(after.drawnCards.map((card) => card.id)).size, 3);
  assert.deepEqual(h.calls.routes, ["/draw"]);
});

test("Random uses the current valid deck and count after deferred caching", async () => {
  let release;
  const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
  await h.ready();
  h.run("drawCards = realDrawCards");
  const pending = h.get("start-draw").emit("click");
  assert.equal(h.calls.cache, 1);
  h.rerender();
  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  assert.equal(draft(h).deckId, "other-deck");
  assert.equal(draft(h).cardCount, 1);
  assert.equal(h.get("start-draw").disabled, false);
  release();
  await pending;
  const after = draft(h);
  assert.equal(after.drawnCards.length, 1);
  assert.deepEqual(after.drawnCards.map((card) => card.id), ["foreign"]);
  assert.deepEqual(h.calls.routes, ["/draw"]);
});

test("Random draws exact distinct selected-deck cards at count boundaries", async () => {
  for (const count of [1, 7]) {
    const h = setup();
    h.run(`
      appState.decks[0].cards = Array.from({ length: 9 }, (_, i) => ({ id: "boundary-" + i }));
      drawCards = realDrawCards;
    `);
    await h.ready();
    await h.document.querySelectorAll(".count-btn")[count - 1].emit("click");
    assert.equal(h.get("start-draw").disabled, false);
    const selectedIds = new Set(JSON.parse(h.run("JSON.stringify(appState.decks[0].cards.map((card) => card.id))")));
    await h.get("start-draw").emit("click");
    const ids = draft(h).drawnCards.map((card) => card.id);
    assert.equal(ids.length, count);
    assert.equal(new Set(ids).size, count);
    for (const id of ids) assert.ok(selectedIds.has(id), `Unexpected card ${id}`);
    assert.equal(h.calls.cache, 1);
    assert.deepEqual(h.calls.routes, ["/draw"]);
  }
});

test("Enter preserves exact question text through a pending cache rerender", async () => {
  let release;
  const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
  await h.ready();
  const question = "  <question> & \"quoted\" 'text'  ";
  // Deliberately bypass input: Enter must copy the textarea's raw value itself.
  h.get("question").value = question;
  const pending = h.get("question").emit("keydown", { key: "Enter" });
  assert.equal(h.calls.cache, 1);
  assert.equal(draft(h).question, question);
  assert.equal(h.get("question").value, question);
  h.rerender();
  assert.equal(draft(h).question, question);
  assert.equal(h.get("question").value, question);
  release();
  await pending;
  assert.equal(draft(h).question, question);
  assert.deepEqual(h.calls.routes, ["/draw"]);
});

test("chosen eligibility never executes or mutates runtime for synthetic click and Enter", async () => {
  for (const ids of [["one", "two", "three"], ["one"], ["one", "one", "two"], ["one", "two", "foreign"], ["one", "two", "three", "foreign"]]) {
    const h = setup();
    populateDraft(h);
    h.run(`appState.draft.chosenCardIds = ${JSON.stringify(ids)}`);
    h.rerender();
    assert.equal(h.get("start-draw").disabled, true);
    assert.match(h.get("chosen-availability").textContent, /not available yet.*Switch to Random/);
    const before = draft(h);
    await h.get("start-draw").emit("click");
    await h.get("question").emit("keydown", { key: "Enter" });
    assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
    assert.deepEqual(draft(h), before);
    assertDescriptionsResolve(h);
  }
});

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
