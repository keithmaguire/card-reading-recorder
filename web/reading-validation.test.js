import test from "node:test";
import assert from "node:assert/strict";

import { validateReadingInputs, validateReadingSetup } from "./reading-validation.js";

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

function freezeSetup(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freezeSetup);
    Object.freeze(value);
  }
  return value;
}

function checkSetup(draft, decks = [makeDeck()]) {
  const before = structuredClone({ draft, decks });
  freezeSetup(draft);
  freezeSetup(decks);
  const result = validateReadingSetup(draft, decks);
  assert.deepEqual({ draft, decks }, before);
  assert.deepEqual(Object.keys(result).sort(), ["errors", "valid"]);
  assert.ok(Array.isArray(result.errors));
  if (result.valid) {
    assert.deepEqual(result, { valid: true, errors: [] });
  } else {
    assertInvalid(result, /./);
  }
  return result;
}

for (const selectionMode of ["random", "choose"]) {
  test(`setup accepts ${selectionMode} with valid common inputs at count boundaries`, () => {
    for (const cardCount of [1, 7]) {
      const chosenCardIds = ["6", "5", "4", "3", "2", "1", "0"].slice(0, cardCount);
      assert.deepEqual(checkSetup(makeDraft({ selectionMode, cardCount, chosenCardIds })), {
        valid: true,
        errors: [],
      });
    }
  });

  test(`setup retains common-input errors unchanged in ${selectionMode} mode`, () => {
    for (const changes of [
      { question: " " },
      { question: 42 },
      { deckId: "missing" },
      { deckId: "TEST-DECK" },
      { deckId: " test-deck " },
      { cardCount: 0 },
      { cardCount: 8 },
      { cardCount: "3" },
      { cardCount: 1.5 },
      { question: "", deckId: null, cardCount: null },
    ]) {
      const draft = makeDraft({ selectionMode, chosenCardIds: ["0", "1", "2"], ...changes });
      const common = validateReadingInputs(draft, [makeDeck()]);
      const result = checkSetup(draft);
      assert.equal(result.valid, false);
      assert.deepEqual(result.errors.slice(0, common.errors.length), common.errors);
    }
    const draft = makeDraft({ selectionMode, chosenCardIds: ["0", "1", "2"] });
    const decks = [makeDeck(["0", "0", "1", "", null, 2])];
    const common = validateReadingInputs(draft, decks);
    const result = checkSetup(draft, decks);
    assertInvalid(result, /too few distinct cards/i);
    assert.deepEqual(result.errors.slice(0, common.errors.length), common.errors);
  });
}

test("setup rejects missing and unknown modes without normalizing them", () => {
  for (const selectionMode of [undefined, null, "", "Random", "CHOOSE", " random ", "other", 0, {}, ["choose"]]) {
    assertInvalid(checkSetup(makeDraft({ selectionMode })), /mode.*random.*choose/i);
  }
  for (const draft of [undefined, null]) {
    assertInvalid(checkSetup(draft), /mode/i);
  }
});

test("random setup ignores absent, malformed, duplicate and stale selections", () => {
  for (const chosenCardIds of [undefined, null, 42, "0", {}, [], ["missing", "missing"], new Array(3)]) {
    assert.equal(checkSetup(makeDraft({ selectionMode: "random", chosenCardIds })).valid, true);
  }
  const draft = makeDraft({ selectionMode: "random" });
  Object.defineProperty(draft, "chosenCardIds", {
    get() { throw new Error("Random mode must not read chosenCardIds"); },
  });
  assert.deepEqual(validateReadingSetup(Object.freeze(draft), freezeSetup([makeDeck()])), {
    valid: true,
    errors: [],
  });
});

test("choose setup requires an actual array", () => {
  for (const chosenCardIds of [undefined, null, "012", 3, {}, { 0: "0", 1: "1", 2: "2", length: 3 }]) {
    assertInvalid(checkSetup(makeDraft({ selectionMode: "choose", chosenCardIds })), /array/i);
  }
});

test("count increases and decreases require correction without filling or truncation", () => {
  const chosenCardIds = ["2", "0", "1"];
  for (const [cardCount, guidance] of [[3, null], [4, /too few/i], [2, /too many/i]]) {
    const result = checkSetup(makeDraft({ selectionMode: "choose", cardCount, chosenCardIds }));
    if (guidance) assertInvalid(result, guidance);
    else assert.equal(result.valid, true);
    assert.deepEqual(chosenCardIds, ["2", "0", "1"]);
  }
  assertInvalid(checkSetup(makeDraft({ selectionMode: "choose", chosenCardIds: [] })), /too few/i);
});

test("choose setup rejects malformed IDs and every sparse position", () => {
  for (const id of ["", undefined, null, 0, false, {}, ["0"], new String("0")]) {
    assertInvalid(checkSetup(makeDraft({ selectionMode: "choose", chosenCardIds: ["1", id, "2"] })), /nonempty string/i);
  }
  for (const index of [0, 1, 2]) {
    const chosenCardIds = ["0", "1", "2"];
    delete chosenCardIds[index];
    assertInvalid(checkSetup(makeDraft({ selectionMode: "choose", chosenCardIds })), /nonempty string/i);
    assert.equal(Object.hasOwn(chosenCardIds, index), false);
  }
});

test("choose setup rejects duplicate and stale IDs without replacement", () => {
  assertInvalid(checkSetup(makeDraft({ selectionMode: "choose", chosenCardIds: ["0", "1", "0"] })), /duplicate/i);
  for (const id of ["missing", " 0 ", "A"]) {
    assertInvalid(checkSetup(makeDraft({ selectionMode: "choose", chosenCardIds: ["0", "1", id] })), /no longer available.*selected deck/i);
  }
});

test("choose setup rejects boxed deck IDs as primitive-string membership matches", () => {
  const decks = [makeDeck([new String("0"), "1", "2", "3"])];
  const draft = makeDraft({ selectionMode: "choose", chosenCardIds: ["0", "1", "2"] });
  assertInvalid(checkSetup(draft, decks), /no longer available.*selected deck/i);
});

test("choose setup uses only the exact matched deck for membership and capacity", () => {
  const decks = [
    makeDeck(["first-a", "first-b", "first-c"]),
    { ...makeDeck(["second-a", "second-b", "second-c"]), id: "second" },
  ];
  const draft = makeDraft({
    selectionMode: "choose",
    deckId: "second",
    chosenCardIds: ["second-c", "second-a", "second-b"],
  });
  assert.equal(checkSetup(draft, decks).valid, true);
  assertInvalid(checkSetup({ ...draft, chosenCardIds: ["first-a", "second-a", "second-b"] }, decks), /selected deck/i);
  assertInvalid(checkSetup({ ...draft, deckId: "SECOND" }, decks), /select.*deck/i);
  assertInvalid(checkSetup({ ...draft, deckId: " second " }, decks), /select.*deck/i);
  assertInvalid(checkSetup({ ...draft, deckId: "2" }, [{ ...makeDeck(), id: 2 }]), /select.*deck/i);
  assertInvalid(checkSetup(draft, [decks[0], { ...decks[1], cards: decks[1].cards.slice(0, 2) }]), /too few distinct cards/i);
});

test("choose setup accepts literal nonempty string identities without canonicalization", () => {
  const chosenCardIds = ["0", " ", "a", " a ", "A"];
  const decks = [makeDeck(chosenCardIds)];
  assert.equal(checkSetup(makeDraft({
    selectionMode: "choose",
    cardCount: chosenCardIds.length,
    chosenCardIds,
  }), decks).valid, true);
});
