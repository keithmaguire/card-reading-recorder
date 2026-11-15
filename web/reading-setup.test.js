import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import * as core from "./app-core.js";
import { renderChosenCards, renderChosenGallery } from "./chosen-cards-ui.js";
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
    addEventListener(name, fn) { this.listeners.set(name, fn); }
    async emit(name, event = {}) { return this.listeners.get(name)?.({ target: this, preventDefault() {}, ...event }); }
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
    ...core, createReadingDraft, changeSelectionMode, changeDraftDeck, changeDraftCount, document,
    renderChosenCards, renderChosenGallery,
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
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "chosen-availability");
  assert.match(h.get("chosen-availability").textContent, /Choose 5 cards.*not available yet/);
  h.run('appState.draft.chosenCardIds = ["two"]');
  await h.mode("choose").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 1);
  h.rerender();
  assert.equal(selection(h), before);
  assert.equal(h.mode("choose").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(visible(h, "chosen"), true);
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "chosen-availability");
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
  for (const button of [...gallery.querySelectorAll("button"), ...summary.querySelectorAll("button")]) await button.emit("click");
  assert.deepEqual(draft(h).chosenCardIds, before.chosenCardIds);
  assert.equal(h.get("start-draw").disabled, true); // complete seeded selection is still unavailable
  assert.match(h.get("chosen-availability").textContent, /Card selection is not available yet/);
  await h.get("start-draw").emit("click");
  await h.get("question").emit("keydown", { key: "Enter" });
  assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
});

test("an eligible unselected gallery card remains inert below the requested count", async () => {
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
  await eligible.emit("click");
  assert.deepEqual(draft(h), before);
  assert.deepEqual(summaryState(), summaryBefore);
  assert.deepEqual(galleryState(), galleryBefore);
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
