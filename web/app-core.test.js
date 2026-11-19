import test from "node:test";
import assert from "node:assert/strict";

import {
  APP_ROUTES,
  buildArchivePayload,
  buildInterpretationDraft,
  buildInterpretationPrefill,
  buildReadingPayload,
  readingRuntimeIdentity,
  clampCardCount,
  createReadingFromDraft,
  normalizeDeckDefinitions,
  normalizeStoredReadings,
  parseRoute,
  sanitizeFilename,
} from "./app-core.js";

test("parseRoute resolves primary and reading routes", () => {
  assert.deepEqual(parseRoute(APP_ROUTES.HOME), { name: "home" });
  assert.deepEqual(parseRoute(APP_ROUTES.HISTORY), { name: "history" });
  assert.deepEqual(parseRoute("/reading/r-42"), { name: "reading", readingId: "r-42" });
  assert.deepEqual(parseRoute("/unknown"), { name: "not-found" });
});

test("clampCardCount keeps values within supported range", () => {
  assert.equal(clampCardCount("x"), 3);
  assert.equal(clampCardCount(0), 1);
  assert.equal(clampCardCount(4.9), 4);
  assert.equal(clampCardCount(99), 7);
});

test("normalizeDeckDefinitions keeps only valid deck definitions", () => {
  const defs = normalizeDeckDefinitions([
    { id: "ok", manifestPath: "/decks/ok/ok.json", basePath: "/decks/ok", cardback: "/decks/ok/cardback.jpg" },
    { id: "", manifestPath: "/bad", basePath: "/bad" },
    null,
  ]);

  assert.deepEqual(defs, [
    {
      id: "ok",
      label: "ok",
      manifestPath: "/decks/ok/ok.json",
      basePath: "/decks/ok",
      cardback: "/decks/ok/cardback.jpg",
    },
  ]);
});

test("normalizeStoredReadings discards malformed data and repairs optional fields", () => {
  const readings = normalizeStoredReadings([
    {
      id: "r-2",
      createdAt: "2026-03-18T10:00:00.000Z",
      question: "Later",
      deckId: "deck-b",
      cards: [{ name: "Moon", imagePath: "/moon.jpg" }],
      interpretation: 42,
    },
    {
      id: "r-1",
      createdAt: "2026-03-18T09:00:00.000Z",
      question: "Earlier",
      deckId: "deck-a",
      deckLabel: "Deck A",
      cards: [{ name: "Sun", position: 3 }],
    },
    {
      id: "",
      createdAt: "bad-date",
      deckId: "broken",
      cards: [],
    },
  ], (deckId) => `label:${deckId}`);

  assert.equal(readings.length, 2);
  assert.equal(readings[0].id, "r-2");
  assert.equal(readings[0].deckLabel, "label:deck-b");
  assert.equal(readings[0].interpretation, "42");
  assert.equal(readings[1].cards[0].position, 3);
});

test("reading runtime identity rejects missing, empty, partial and mismatched cards", () => {
  const draft = { question: "Question", deckId: "deck", cardCount: 2,
    selectionMode: "choose", chosenCardIds: ["one", "two"],
    drawnCards: [{ id: "one" }, { id: "two" }] };
  const identity = readingRuntimeIdentity(draft);
  assert.equal(typeof identity, "string");
  for (const drawnCards of [undefined, {}, [], [{ id: "one" }],
    [{ id: "one" }, { id: "one" }], [{}, {}], [{ id: "two" }, { id: "one" }]]) {
    assert.equal(readingRuntimeIdentity({ ...draft, drawnCards }), null);
  }
  for (const change of [{ question: "Replacement" }, { deckId: "other" },
    { cardCount: 1 }, { selectionMode: "random" }]) {
    assert.notEqual(readingRuntimeIdentity({ ...draft, ...change }), identity);
  }
  assert.equal(readingRuntimeIdentity({ ...draft, revealed: { 0: true },
    interpretationText: "Edited", interpretationDirty: true }), identity);
});

test("createReadingFromDraft snapshots the current draft", () => {
  const reading = createReadingFromDraft({
    question: "What should I focus on?",
    deckId: "rw",
    cardCount: 3,
    interpretationText: "Take it slowly.",
    drawnCards: [
      { id: "c1", name: "The Fool", filename: "fool.jpg", imagePath: "/cards/fool.jpg", position: 1 },
    ],
  }, (deckId) => `Deck:${deckId}`, "2026-03-18T10:15:00.000Z");

  assert.equal(reading.createdAt, "2026-03-18T10:15:00.000Z");
  assert.equal(reading.deckLabel, "Deck:rw");
  assert.equal(reading.cards[0].name, "The Fool");
  assert.match(reading.id, /^r-\d+$/);
});

test("buildReadingPayload includes text, message copy, JSON, and attachment metadata", () => {
  const reading = {
    id: "r-1",
    createdAt: "2026-03-18T10:15:00.000Z",
    question: "What should I focus on?",
    deckId: "rw",
    deckLabel: "Rider-Waite",
    cards: [
      { position: 1, name: "The Fool", imagePath: "/cards/fool.jpg" },
    ],
    interpretation: "Begin again.",
  };

  const payload = buildReadingPayload(reading, { origin: "https://example.test" });

  assert.equal(payload.textFilename, "reading-2026-03-18-rider-waite-what-should-i-focus-on.txt");
  assert.equal(payload.messageTextContent, payload.textContent);
  const parsed = JSON.parse(payload.jsonContent);
  assert.equal(parsed.cardImages[0].imageUrl, "https://example.test/cards/fool.jpg");
});

test("buildReadingPayload avoids duplicating the card list when interpretation uses untouched prefill", () => {
  const cards = [
    { position: 1, name: "The Fool", imagePath: "/cards/fool.jpg" },
    { position: 2, name: "The Star", imagePath: "/cards/star.jpg" },
  ];
  const reading = {
    id: "r-2",
    createdAt: "2026-03-18T10:15:00.000Z",
    question: "What should I focus on?",
    deckId: "rw",
    deckLabel: "Rider-Waite",
    cards,
    interpretation: `${buildInterpretationPrefill(cards)}A fresh start is emerging.`,
  };

  const payload = buildReadingPayload(reading, { origin: "https://example.test" });

  assert.equal((payload.textContent.match(/Cards \(2\):/g) || []).length, 1);
});

test("buildReadingPayload keeps the explicit cards section if the prefill was edited", () => {
  const cards = [
    { position: 1, name: "The Fool", imagePath: "/cards/fool.jpg" },
    { position: 2, name: "The Star", imagePath: "/cards/star.jpg" },
  ];
  const reading = {
    id: "r-3",
    createdAt: "2026-03-18T10:15:00.000Z",
    question: "What should I focus on?",
    deckId: "rw",
    deckLabel: "Rider-Waite",
    cards,
    interpretation: "Cards (2):\n- 1. The Fool\n- 2. The Star changed\n\nA fresh start is emerging.",
  };

  const payload = buildReadingPayload(reading, { origin: "https://example.test" });

  assert.equal((payload.textContent.match(/Cards \(2\):/g) || []).length, 2);
});

test("buildInterpretationPrefill mirrors the shared card list format", () => {
  const text = buildInterpretationPrefill([
    { position: 1, name: "The Fool" },
    { position: 2, name: "The Star" },
  ]);

  assert.equal(text, [
    "Cards (2):",
    "- 1. The Fool",
    "- 2. The Star",
    "",
  ].join("\n"));
});

test("buildInterpretationDraft includes placeholders for unrevealed cards", () => {
  const text = buildInterpretationDraft([
    { position: 1, name: "The Fool" },
    { position: 2, name: "The Star" },
  ], { 1: true });

  assert.equal(text, [
    "Cards (2):",
    "- 1. [Face down]",
    "- 2. The Star",
    "",
  ].join("\n"));
});

test("buildArchivePayload includes only selected readings", () => {
  const payload = buildArchivePayload([
    {
      id: "r-1",
      createdAt: "2026-03-18T10:15:00.000Z",
      question: "First",
      deckId: "deck-a",
      deckLabel: "Deck A",
      cards: [{ name: "Sun" }],
      interpretation: "One",
    },
    {
      id: "r-2",
      createdAt: "2026-03-18T11:15:00.000Z",
      question: "Second",
      deckId: "deck-b",
      cards: [{ name: "Moon" }],
      interpretation: "Two",
    },
  ], ["r-2"], {
    deckLabelResolver: (deckId) => `Deck:${deckId}`,
    nowIso: "2026-03-18T12:30:00.000Z",
  });

  assert.match(payload.textFilename, /^reading-archive-\d{8}-\d{4}\.txt$/);
  assert.match(payload.textContent, /Second/);
  assert.doesNotMatch(payload.textContent, /First/);
  const parsed = JSON.parse(payload.jsonContent);
  assert.equal(parsed.totalReadings, 1);
  assert.equal(parsed.readings[0].deckId, "deck-b");
});

test("sanitizeFilename strips unsafe characters and truncates output", () => {
  const filename = sanitizeFilename("A Very Loud File Name !!!?.json");
  assert.equal(filename, "a-very-loud-file-name-.json");
  assert.ok(sanitizeFilename("x".repeat(200)).length <= 96);
});
