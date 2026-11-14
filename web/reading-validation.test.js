import test from "node:test";
import assert from "node:assert/strict";

import { validateReadingInputs } from "./reading-validation.js";

function makeDeck(ids = ["0", "1", "2", "3", "4", "5", "6"]) {
  return { id: "test-deck", cards: ids.map((id) => ({ id, name: "Same name" })) };
}

function makeDraft(changes = {}) {
  return {
    question: "  What should I focus on?  ",
    deckId: "test-deck",
    cardCount: 3,
    ...changes,
  };
}

function assertInvalid(result, guidance) {
  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
  assert.ok(result.errors.every((error) => typeof error === "string" && error.trim().length > 0));
  assert.ok(result.errors.some((error) => guidance.test(error)), result.errors.join("; "));
}

for (const cardCount of [1, 7]) {
  test(`accepts ${cardCount} cards and returns the exact success shape`, () => {
    assert.deepEqual(validateReadingInputs(makeDraft({ cardCount }), [makeDeck()]), {
      valid: true,
      errors: [],
    });
  });
}

test("requires a non-whitespace string question", () => {
  for (const question of [undefined, null, "", " \t\n", 42, true, {}, ["question"]]) {
    assertInvalid(validateReadingInputs(makeDraft({ question }), [makeDeck()]), /enter.*question/i);
  }
});

test("requires an exact match in the supplied decks, never a first-deck fallback", () => {
  for (const deckId of [undefined, null, "", "unknown", "TEST-DECK", " test-deck ", 0]) {
    assertInvalid(validateReadingInputs(makeDraft({ deckId }), [makeDeck()]), /select.*deck/i);
  }
  assertInvalid(validateReadingInputs(makeDraft(), []), /select.*deck/i);
  assertInvalid(validateReadingInputs(makeDraft({ deckId: "0" }), [{ ...makeDeck(), id: 0 }]), /select.*deck/i);
  assert.deepEqual(validateReadingInputs(makeDraft(), [{ ...makeDeck(), id: "other" }, makeDeck()]), {
    valid: true,
    errors: [],
  });
});

test("capacity rejects an insufficient second deck despite a sufficient first deck", () => {
  const decks = [
    { ...makeDeck(["first-a", "first-b", "first-c"]), id: "first" },
    { ...makeDeck(["selected-a"]), id: "selected" },
  ];
  const result = validateReadingInputs(makeDraft({ deckId: "selected" }), decks);
  assertInvalid(result, /lower.*count/i);
  assert.ok(result.errors.some((error) => /select.*another deck/i.test(error)));
});

test("capacity accepts a sufficient second deck despite an empty first deck", () => {
  const decks = [
    { ...makeDeck([]), id: "first" },
    { ...makeDeck(["selected-a", "selected-b", "selected-c"]), id: "selected" },
  ];
  assert.deepEqual(validateReadingInputs(makeDraft({ deckId: "selected" }), decks), {
    valid: true,
    errors: [],
  });
});

test("rejects counts outside 1–7 and non-integers without coercion", () => {
  for (const cardCount of [0, 8, -1, 1.5, "1", "7", NaN, Infinity, -Infinity, undefined, null, true]) {
    assertInvalid(validateReadingInputs(makeDraft({ cardCount }), [makeDeck()]), /choose.*whole-number.*1.*7/i);
  }
});

test("small decks allow exact capacity but reject excess with corrective guidance", () => {
  const deck = makeDeck(["a", "b"]);
  assert.deepEqual(validateReadingInputs(makeDraft({ cardCount: 2 }), [deck]), {
    valid: true,
    errors: [],
  });
  const result = validateReadingInputs(makeDraft(), [deck]);
  assertInvalid(result, /lower.*count/i);
  assert.ok(result.errors.some((error) => /select.*another deck/i.test(error)));
  assertInvalid(validateReadingInputs(makeDraft({ cardCount: 1 }), [makeDeck([])]), /lower.*count/i);
});

test("capacity counts distinct nonempty string IDs, not entries or display names", () => {
  const deck = makeDeck(["a", "a", "", undefined, null, 0, false, {}, "0"]);
  deck.cards.push({}, null);
  assert.deepEqual(validateReadingInputs(makeDraft({ cardCount: 2 }), [deck]), {
    valid: true,
    errors: [],
  });
  assertInvalid(validateReadingInputs(makeDraft(), [deck]), /distinct cards/i);
  assert.deepEqual(validateReadingInputs(makeDraft(), [makeDeck(["a", "b", "c"])]), {
    valid: true,
    errors: [],
  });
});

test("duplicate card IDs remain one identity despite different display names", () => {
  const deck = {
    id: "test-deck",
    cards: [
      { id: "same-id", name: "First name" },
      { id: "same-id", name: "Second name" },
    ],
  };
  const result = validateReadingInputs(makeDraft({ cardCount: 2 }), [deck]);
  assertInvalid(result, /lower.*count/i);
  assert.ok(result.errors.some((error) => /select.*another deck/i.test(error)));
});

test("card IDs are case-sensitive literal identities", () => {
  assert.deepEqual(validateReadingInputs(makeDraft({ cardCount: 2 }), [makeDeck(["A", "a"])]), {
    valid: true,
    errors: [],
  });
});

test("card IDs preserve whitespace and are not trimmed or canonicalized", () => {
  assert.deepEqual(validateReadingInputs(makeDraft(), [makeDeck([" ", "a", " a "])]), {
    valid: true,
    errors: [],
  });
});

test("reports independent question, deck and count errors together", () => {
  const result = validateReadingInputs(makeDraft({ question: " ", deckId: "missing", cardCount: 8 }), []);
  assertInvalid(result, /question/i);
  assert.equal(result.errors.length, 3);
  assert.ok(result.errors.some((error) => /select.*deck/i.test(error)));
  assert.ok(result.errors.some((error) => /whole-number/i.test(error)));
});

test("reports question and capacity errors independently", () => {
  const result = validateReadingInputs(makeDraft({ question: "" }), [makeDeck(["a"])]);
  assertInvalid(result, /question/i);
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors.some((error) => /lower.*count/i.test(error)));
});

test("checks capacity only for a matched deck and a valid count", () => {
  const result = validateReadingInputs(makeDraft({ cardCount: 8 }), [makeDeck([])]);
  assertInvalid(result, /whole-number/i);
  assert.equal(result.errors.length, 1);
  const missingDeck = validateReadingInputs(makeDraft({ deckId: "missing" }), [makeDeck([])]);
  assertInvalid(missingDeck, /select.*deck/i);
  assert.equal(missingDeck.errors.length, 1);
});

test("random readings need no selection and mode/selection/gallery fields are ignored", () => {
  for (const fields of [
    {},
    { selectionMode: "random", chosenCardIds: [] },
    { selectionMode: "choose", chosenCardIds: [] },
    { selectionMode: "arbitrary", chosenCardIds: ["missing", "missing"], gallerySearch: "no matches" },
    { selectionMode: null, chosenCardIds: null, gallerySearch: 42 },
  ]) {
    assert.deepEqual(validateReadingInputs(makeDraft(fields), [makeDeck()]), {
      valid: true,
      errors: [],
    });
  }
});

test("frozen inputs remain unchanged on success and rejection, without clamping", () => {
  const deck = makeDeck(["a", "b"]);
  deck.cards.forEach(Object.freeze);
  Object.freeze(deck.cards);
  Object.freeze(deck);
  const decks = Object.freeze([deck]);
  for (const changes of [
    { cardCount: 2 },
    { cardCount: 3 },
    { cardCount: 8 },
    { cardCount: "2" },
    { deckId: "missing" },
    { question: " " },
  ]) {
    const draft = Object.freeze(makeDraft({ ...changes, chosenCardIds: Object.freeze([]) }));
    const before = structuredClone({ draft, decks });
    const result = validateReadingInputs(draft, decks);
    assert.equal(result.valid, changes.cardCount === 2);
    assert.deepEqual({ draft, decks }, before);
  }
});
