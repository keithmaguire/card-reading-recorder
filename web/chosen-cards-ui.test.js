import test from "node:test";
import assert from "node:assert/strict";

import { filterChosenCards, renderChosenCards } from "./chosen-cards-ui.js";

const deck = {
  id: "selected-deck",
  cards: Array.from({ length: 8 }, (_, index) => ({
    id: `card-${index + 1}`,
    name: `Card ${index + 1}`,
    imagePath: `/selected/${index + 1}.jpg`,
  })),
};
const draft = { chosenCardIds: [], gallerySearch: "", cardCount: 3 };

function galleryButtons(html) {
  return [...html.matchAll(/<button\b[^>]*data-choose-card-id="([^"]*)"[^>]*>[\s\S]*?<\/button>/g)];
}

function selectionIds(html) {
  const selection = html.match(/<ol id="chosen-selection"[^>]*>([\s\S]*?)<\/ol>/)[1];
  return [...selection.matchAll(/<li[^>]*data-card-id="([^"]*)"/g)].map((match) => match[1]);
}

test("default gallery renders every selected-deck image and name as native unselected buttons", () => {
  const html = renderChosenCards(deck, draft);
  const buttons = galleryButtons(html);
  assert.equal(buttons.length, 8);
  for (const [index, button] of buttons.entries()) {
    assert.equal(button[1], deck.cards[index].id);
    assert.match(button[0], /type="button"/);
    assert.match(button[0], /aria-pressed="false"/);
    assert.ok(button[0].includes(`src="${deck.cards[index].imagePath}"`));
    assert.ok(button[0].includes(`alt="${deck.cards[index].name}"`));
    assert.ok(button[0].includes(`<span class="chosen-card-name">${deck.cards[index].name}</span>`));
  }
  assert.match(html, /Showing 8 of 8 cards/);
  assert.match(html, /0 of 3 cards selected/);
  assert.match(html, /No cards selected yet/);
  assert.deepEqual(selectionIds(html), []);
});

test("search uses only the current deck and excludes foreign selections from positions", () => {
  const html = renderChosenCards(deck, {
    ...draft,
    chosenCardIds: ["foreign-card", "card-2"],
    gallerySearch: "cArD 2",
  });
  assert.deepEqual(galleryButtons(html).map((button) => button[1]), ["card-2"]);
  assert.deepEqual(selectionIds(html), ["card-2"]);
  assert.match(html, /Showing 1 of 8 cards/);
  assert.match(html, /src="\/selected\/2.jpg"/);
  assert.doesNotMatch(html, /Foreign|foreign/);
  assert.match(galleryButtons(html)[0][0], /aria-label="Card 2 — Selected position 1"/);
  assert.match(html, /1 of 3 cards selected/);

  const otherDeck = { id: "other", cards: [{ id: "other-card", name: "Other", imagePath: "/other.jpg" }] };
  const otherHtml = renderChosenCards(otherDeck, { ...draft, chosenCardIds: ["card-2", "other-card"] });
  assert.deepEqual(selectionIds(otherHtml), ["other-card"]);
  assert.doesNotMatch(otherHtml, /selected\/|card-2/);
});

test("filtered gallery preserves full-deck selection order and accessible positions", () => {
  const html = renderChosenCards(deck, {
    ...draft,
    chosenCardIds: ["card-7", "card-2", "card-5"],
    gallerySearch: "Card 2",
  });
  assert.deepEqual(selectionIds(html), ["card-7", "card-2", "card-5"]);
  assert.equal(galleryButtons(html).length, 1);
  assert.match(galleryButtons(html)[0][0], /aria-pressed="true"/);
  assert.match(galleryButtons(html)[0][0], /aria-label="Card 2 — Selected position 2"/);
  assert.match(galleryButtons(html)[0][0], />Selected position 2<\/span>/);
  assert.match(html, /3 of 3 cards selected/);
  assert.match(html, /data-remove-chosen-card-id="card-7" aria-label="Remove Card 7 from position 1"/);
});

test("empty results retain the independent ordered selection and removal controls", () => {
  const html = renderChosenCards(deck, {
    ...draft,
    chosenCardIds: ["card-3", "card-1"],
    gallerySearch: "missing",
  });
  assert.match(html, /No cards match your search/);
  assert.match(html, /Showing 0 of 8 cards/);
  assert.equal(galleryButtons(html).length, 0);
  assert.deepEqual(selectionIds(html), ["card-3", "card-1"]);
  assert.equal((html.match(/data-remove-chosen-card-id=/g) || []).length, 2);
  assert.match(html, /<\/div>\s*<h3 id="chosen-selection-heading">/);
});

for (let count = 1; count <= 7; count += 1) {
  test(`renders ${count} chosen cards with consecutive positions after reordering`, () => {
    const ids = deck.cards.slice(0, count).map((card) => card.id).reverse();
    const html = renderChosenCards(deck, { ...draft, cardCount: count, chosenCardIds: ids });
    assert.deepEqual(selectionIds(html), ids);
    assert.ok(html.includes(`${count} of ${count} cards selected`));
    for (const [index, id] of ids.entries()) {
      const button = galleryButtons(html).find((match) => match[1] === id)[0];
      assert.match(button, /aria-pressed="true"/);
      assert.ok(button.includes(`Selected position ${index + 1}`));
      assert.ok(html.includes(`data-remove-chosen-card-id="${id}" aria-label="Remove Card ${Number(id.slice(5))} from position ${index + 1}"`));
    }
    for (const button of galleryButtons(html)) assert.doesNotMatch(button[0], /disabled/);
    for (const button of html.matchAll(/<button\b[^>]*data-remove-chosen-card-id="[^"]*"[^>]*>/g)) assert.doesNotMatch(button[0], /disabled/);
    assert.doesNotMatch(html, /tabindex="-1"|onclick=/);
  });
}

for (const [ids, count] of [[[], 3], [["card-2"], 3], [["card-7", "card-2", "card-5"], 3], [["card-7", "card-2", "card-5"], 1]]) {
  test(`movement controls use selected-list boundaries for ${ids.length} of ${count} cards`, () => {
    const html = renderChosenCards(deck, { ...draft, chosenCardIds: ids, cardCount: count });
    const moves = [...html.matchAll(/<button\b[^>]*data-move-chosen-card-id="([^"]*)" data-move-offset="(-?1)"[^>]*>(Earlier|Later)<\/button>/g)];
    assert.equal(moves.length, ids.length * 2);
    for (const [index, id] of ids.entries()) {
      const name = deck.cards.find((card) => card.id === id).name;
      for (const offset of [-1, 1]) {
        const button = moves.find((match) => match[1] === id && Number(match[2]) === offset)[0];
        assert.match(button, /type="button"/);
        assert.ok(button.includes(`aria-label="Move ${name} ${offset === -1 ? "earlier" : "later"} from position ${index + 1}"`));
        assert.equal(/ disabled/.test(button), offset === -1 ? index === 0 : index === ids.length - 1);
      }
    }
    for (const button of html.matchAll(/<button\b[^>]*data-remove-chosen-card-id="[^"]*"[^>]*>/g)) assert.doesNotMatch(button[0], /disabled/);
  });
}

test("accessibility references resolve to search context and the selection heading", () => {
  const html = renderChosenCards(deck, { ...draft, chosenCardIds: ["card-2", "card-5"] });
  function elementById(id) {
    const matches = [...html.matchAll(new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bid="${id}"[^>]*>`, "g"))];
    assert.equal(matches.length, 1, `unique target for ${id}`);
    return matches[0];
  }
  function reference(element, attribute) {
    const match = element.match(new RegExp(`${attribute}="([^"]+)"`));
    assert.ok(match, `${attribute} exists`);
    return match[1];
  }

  const label = html.match(/<label\b[^>]*>/)[0];
  const search = elementById(reference(label, "for"));
  assert.equal(search[1], "input");
  assert.match(search[0], /id="chosen-search" type="search"/);
  const gallery = elementById(reference(search[0], "aria-controls"));
  assert.equal(gallery[1], "div");
  assert.match(gallery[0], /class="chosen-gallery"/);
  assert.match(gallery[0], /role="group"/);
  assert.match(gallery[0], /aria-label="Cards in selected deck"/);
  const ids = [...html.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const reference of html.matchAll(/(?:for|aria-controls|aria-describedby|aria-labelledby)="([^"]+)"/g)) {
    for (const id of reference[1].split(/\s+/)) elementById(id);
  }
  const count = elementById(reference(search[0], "aria-describedby"));
  assert.equal(count[1], "p");
  assert.match(count[0], /role="status"/);
  assert.ok(html.includes(`${count[0]}Showing 8 of 8 cards.</p>`));
  const help = elementById(reference(gallery[0], "aria-describedby"));
  assert.equal(help[1], "p");
  assert.ok(html.includes(`${help[0]}2 of 3 cards selected.`));
  const selection = elementById("chosen-selection");
  assert.equal(selection[1], "ol");
  const heading = elementById(reference(selection[0], "aria-labelledby"));
  assert.equal(heading[1], "h3");
  assert.ok(html.includes(`${heading[0]}Selected cards</h3>`));

  const removeButtons = [...html.matchAll(/<button\b[^>]*data-remove-chosen-card-id="[^"]*"[^>]*>/g)];
  assert.equal(removeButtons.length, 2);
  for (const button of removeButtons) assert.match(button[0], /type="button"/);
});

test("over-count selection retains every card, ordered position and removal control", () => {
  const ids = ["card-7", "card-2", "card-5"];
  const html = renderChosenCards(deck, { ...draft, cardCount: 1, chosenCardIds: ids });
  assert.deepEqual(selectionIds(html), ids);
  assert.match(html, /3 of 1 cards selected/);
  const items = [...html.matchAll(/<li\b[^>]*data-card-id="([^"]*)"[^>]*>([\s\S]*?)<\/li>/g)];
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((item) => item[1]), ids);
  for (const [index, item] of items.entries()) {
    const card = deck.cards.find((card) => card.id === item[1]);
    assert.ok(item[2].includes(`Position ${index + 1}: ${card.name}</span>`));
    assert.ok(item[2].includes(`data-remove-chosen-card-id="${card.id}" aria-label="Remove ${card.name} from position ${index + 1}"`));
    const button = galleryButtons(html).find((match) => match[1] === card.id)[0];
    assert.match(button, /aria-pressed="true"/);
    assert.ok(button.includes(`aria-label="${card.name} — Selected position ${index + 1}"`));
  }
});

test("mixed gallery exposes selected and unselected names and positions for every card", () => {
  const ids = ["card-6", "card-2", "card-4"];
  const buttons = galleryButtons(renderChosenCards(deck, { ...draft, chosenCardIds: ids }));
  assert.equal(buttons.length, deck.cards.length);
  for (const card of deck.cards) {
    const button = buttons.find((match) => match[1] === card.id)[0];
    const position = ids.indexOf(card.id) + 1;
    const state = position ? `Selected position ${position}` : "Not selected";
    assert.ok(button.includes(`aria-pressed="${Boolean(position)}"`));
    assert.ok(button.includes(`aria-label="${card.name} — ${state}"`));
    assert.ok(button.includes(`<span class="chosen-card-state">${state}</span>`));
    if (!position) assert.doesNotMatch(button, /Selected position/);
  }
});

test("escapes search, card identities, names and image attributes", () => {
  const value = `A&<>"'`;
  const escaped = "A&amp;&lt;&gt;&quot;&#39;";
  const specialDeck = { cards: [{ id: value, name: value, imagePath: `/cards/${value}.jpg` }] };
  const html = renderChosenCards(specialDeck, { ...draft, chosenCardIds: [value], gallerySearch: value });
  assert.ok(html.includes(`value="${escaped}"`));
  assert.ok(html.includes(`data-choose-card-id="${escaped}"`));
  assert.ok(html.includes(`data-card-id="${escaped}"`));
  assert.ok(html.includes(`data-remove-chosen-card-id="${escaped}"`));
  assert.ok(html.includes(`data-move-chosen-card-id="${escaped}" data-move-offset="-1" aria-label="Move ${escaped} earlier from position 1"`));
  assert.ok(html.includes(`data-move-chosen-card-id="${escaped}" data-move-offset="1" aria-label="Move ${escaped} later from position 1"`));
  assert.ok(html.includes(`src="/cards/${escaped}.jpg"`));
  assert.ok(html.includes(`alt="${escaped}"`));
  assert.ok(html.includes(`aria-label="${escaped} — Selected position 1"`));
  assert.ok(html.includes(`Position 1: ${escaped}</span>`));
  assert.doesNotMatch(html, /A&<>/);
  assert.match(html, /<label for="chosen-search">Search cards/);
  assert.match(html, /id="chosen-search" type="search"/);
});

test("search derives a case-insensitive name-only view without mutating ordered choices", () => {
  const namedDeck = Object.freeze({ cards: Object.freeze([
    Object.freeze({ id: "moon-id", name: "The Sun", imagePath: "/moon.jpg" }),
    Object.freeze({ id: "sun-id", name: "The Moon", imagePath: "/sun.jpg" }),
  ]) });
  const chosenCardIds = Object.freeze(["sun-id", "moon-id"]);
  for (const [query, expected] of [["sUn", ["moon-id"]], ["MOON", ["sun-id"]], ["sun-id", []], ["moon.jpg", []], ["missing", []], ["", ["moon-id", "sun-id"]]]) {
    const state = Object.freeze({ ...draft, gallerySearch: query, chosenCardIds });
    assert.deepEqual(filterChosenCards(namedDeck, query).map((card) => card.id), expected);
    const html = renderChosenCards(namedDeck, state);
    assert.deepEqual(galleryButtons(html).map((button) => button[1]), expected);
    assert.deepEqual(selectionIds(html), chosenCardIds);
    assert.ok(html.includes(`Showing ${expected.length} of 2 cards.`));
    if (!expected.length) assert.match(html, /No cards match your search/);
  }
});

test("missing images have a readable placeholder and retain the name", () => {
  const html = renderChosenCards({ cards: [{ id: "missing", name: "No image" }] }, draft);
  assert.match(html, /Image unavailable/);
  assert.match(html, /chosen-card-name">No image/);
  assert.doesNotMatch(html, /<img/);
});

test("rendering is deterministic and does not mutate frozen inputs", () => {
  const frozenDeck = Object.freeze({ cards: Object.freeze(deck.cards.map((card) => Object.freeze({ ...card }))) });
  const frozenDraft = Object.freeze({ ...draft, gallerySearch: "cArD", chosenCardIds: Object.freeze(["card-4", "card-1"]) });
  const before = JSON.stringify([frozenDeck, frozenDraft]);
  const html = renderChosenCards(frozenDeck, frozenDraft);
  assert.equal(html, renderChosenCards(frozenDeck, frozenDraft));
  assert.deepEqual(galleryButtons(html).map((button) => button[1]), deck.cards.map((card) => card.id));
  assert.deepEqual(selectionIds(html), ["card-4", "card-1"]);
  assert.equal(JSON.stringify([frozenDeck, frozenDraft]), before);
});
