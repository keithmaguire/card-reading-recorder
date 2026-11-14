import test from "node:test";
import assert from "node:assert/strict";

import {
  computeFittedStripLayout,
  renderCardGrid,
  renderCardSlot,
  renderDeckTile,
} from "./app-ui.js";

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

test("renderCardSlot can suppress repeated face-down instructions", () => {
  const html = renderCardSlot({
    card: { position: 1, name: "The Sun", imagePath: "/sun.jpg" },
    deckCardback: "/back.jpg",
    asButton: true,
    showFaceDownInstruction: false,
  });

  assert.doesNotMatch(html, /Face Down/);
  assert.doesNotMatch(html, /Tap to reveal/);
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

test("computeFittedStripLayout keeps max card width when overlap stays within one quarter", () => {
  const layout = computeFittedStripLayout({
    containerWidth: 720,
    itemCount: 4,
    maxItemWidth: 220,
    minItemWidth: 90,
    maxOverlapRatio: 0.25,
    maxGap: 16,
  });

  assert.equal(layout.itemWidth, 220);
  assert.equal(layout.overlap, 53.33);
  assert.equal(layout.gap, 0);
});

test("computeFittedStripLayout shrinks cards once quarter-overlap would be exceeded", () => {
  const layout = computeFittedStripLayout({
    containerWidth: 520,
    itemCount: 4,
    maxItemWidth: 220,
    minItemWidth: 90,
    maxOverlapRatio: 0.25,
    maxGap: 16,
  });

  assert.ok(layout.itemWidth < 220);
  assert.equal(layout.overlap, Math.round(layout.itemWidth * 0.25 * 100) / 100);
  assert.equal(layout.gap, 0);
  assert.ok((layout.itemWidth * 4) - (layout.overlap * 3) <= 520.5);
});
