import test from "node:test";
import assert from "node:assert/strict";

import { renderCardGrid, renderCardSlot, renderDeckTile } from "./app-ui.js";

test("renderDeckTile renders shared deck markup with selection state", () => {
  const html = renderDeckTile({
    id: "deck-a",
    label: "Deck A",
    cardback: "/back.jpg",
    cards: [{ imagePath: "/first.jpg", name: "First" }],
  }, {
    selected: true,
    dataAttribute: "data-browse-deck",
  });

  assert.match(html, /data-browse-deck="deck-a"/);
  assert.match(html, /deck-tile--compact selected/);
  assert.match(html, /Deck A/);
});

test("renderDeckTile renders detailed deck metadata when requested", () => {
  const html = renderDeckTile({
    id: "deck-a",
    label: "Deck A",
    description: "Painterly and warm",
    cardback: "/back.jpg",
    cards: [{ imagePath: "/first.jpg", name: "First" }],
  }, {
    detail: "full",
    metaItems: ["78 cards", "Cached"],
  });

  assert.match(html, /deck-tile--full/);
  assert.match(html, /Painterly and warm/);
  assert.match(html, /78 cards/);
  assert.match(html, /Cached/);
});

test("renderCardSlot uses button markup for interactive cards", () => {
  const html = renderCardSlot({
    card: { position: 2, name: "The Moon", imagePath: "/moon.jpg" },
    deckCardback: "/back.jpg",
    interactiveAttribute: 'data-reveal="1"',
    asButton: true,
  });

  assert.match(html, /^<button /);
  assert.match(html, /data-reveal="1"/);
  assert.match(html, /Tap to reveal/);
});

test("renderCardGrid renders face-up cards consistently for reading views", () => {
  const html = renderCardGrid([
    { position: 1, name: "The Sun", imagePath: "/sun.jpg" },
    { position: 2, name: "The Moon", imagePath: "/moon.jpg" },
  ], {
    deckCardback: "/back.jpg",
    forceFaceUp: true,
    gridClass: "reading-detail-cards",
  });

  assert.match(html, /class="cards reading-detail-cards"/);
  assert.equal((html.match(/class="card-slot revealed"/g) || []).length, 2);
  assert.match(html, /The Sun/);
  assert.doesNotMatch(html, /Card 1 of/);
});
