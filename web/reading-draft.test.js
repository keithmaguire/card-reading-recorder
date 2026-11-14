import test from "node:test";
import assert from "node:assert/strict";

import {
  addChosenCard,
  changeDraftCount,
  changeDraftDeck,
  changeSelectionMode,
  createReadingDraft,
  moveChosenCard,
  removeChosenCard,
} from "./reading-draft.js";

function populatedDraft(selectionMode = "choose") {
  return Object.freeze({
    ...createReadingDraft(),
    question: "What should I focus on?",
    deckId: "rw-tarot",
    cardCount: 3,
    selectionMode,
    chosenCardIds: Object.freeze(["17", "2", "10"]),
    gallerySearch: "moon",
    unrelated: "preserve me",
  });
}

function assertTransition(draft, transition, changes) {
  const before = { ...draft, chosenCardIds: [...draft.chosenCardIds] };
  const result = transition(draft);
  assert.notStrictEqual(result, draft);
  assert.deepEqual(result, { ...before, ...changes });
  assert.deepEqual(draft, before);
  return result;
}

const deck = Object.freeze({
  id: "rw-tarot",
  cards: Object.freeze(
    ["17", "2", "10", "3", "4", "5", "6", "7"].map((id) =>
      Object.freeze({ id, name: "Shared display name" }),
    ),
  ),
});

function selectionDraft(chosenCardIds, cardCount = 3) {
  return Object.freeze({
    ...populatedDraft(),
    chosenCardIds: Object.freeze(chosenCardIds),
    cardCount,
  });
}

function assertSelectionTransition(draft, transition, chosenCardIds) {
  const result = assertTransition(draft, transition, { chosenCardIds });
  assert.notStrictEqual(result.chosenCardIds, draft.chosenCardIds);
  return result;
}

test("fresh drafts default to Random with independent empty choices and search", () => {
  const first = createReadingDraft();
  const second = createReadingDraft();

  assert.deepEqual(first, {
    question: "",
    deckId: "",
    cardCount: 3,
    selectionMode: "random",
    chosenCardIds: [],
    gallerySearch: "",
  });
  assert.deepEqual(second, first);
  assert.notStrictEqual(first, second);
  assert.notStrictEqual(first.chosenCardIds, second.chosenCardIds);
  first.chosenCardIds.push("17");
  assert.deepEqual(second.chosenCardIds, []);
});

for (const [from, to] of [["random", "choose"], ["choose", "random"]]) {
  test(`switching ${from} to ${to} clears choices and retains other draft fields`, () => {
    assertTransition(populatedDraft(from), (draft) => changeSelectionMode(draft, to), {
      selectionMode: to,
      chosenCardIds: [],
    });
  });
}

test("changing decks clears choices and search while retaining other draft fields", () => {
  assertTransition(populatedDraft(), (draft) => changeDraftDeck(draft, "cbd-tarot"), {
    deckId: "cbd-tarot",
    chosenCardIds: [],
    gallerySearch: "",
  });
});

test("increasing count retains ordered choices, search and other draft fields", () => {
  assertTransition(populatedDraft(), (draft) => changeDraftCount(draft, 5), {
    cardCount: 5,
  });
});

test("decreasing count retains all ordered choices even above the new count", () => {
  const result = assertTransition(populatedDraft(), (draft) => changeDraftCount(draft, 1), {
    cardCount: 1,
  });
  assert.ok(result.chosenCardIds.length > result.cardCount);
});

test("adding appends only the supplied identity and preserves frozen inputs", () => {
  const beforeDeck = structuredClone(deck);
  const draft = selectionDraft(["17"]);
  assertSelectionTransition(draft, (value) => addChosenCard(value, deck, "10"), ["17", "10"]);
  assert.deepEqual(deck, beforeDeck);
});

test("distinct IDs with the same display name can both be selected", () => {
  const first = addChosenCard(selectionDraft([]), deck, "17");
  assertSelectionTransition(first, (value) => addChosenCard(value, deck, "2"), ["17", "2"]);
});

for (const cardCount of [1, 7]) {
  test(`addition accepts count boundary ${cardCount} until full`, () => {
    let draft = selectionDraft([], cardCount);
    const ids = deck.cards.slice(0, cardCount).map((card) => card.id);
    for (const [index, id] of ids.entries()) {
      draft = assertSelectionTransition(
        draft,
        (value) => addChosenCard(value, deck, id),
        ids.slice(0, index + 1),
      );
    }
    assert.strictEqual(addChosenCard(draft, deck, "7"), draft);
  });
}

for (const cardCount of [0, -1, 8, 1.5, NaN, Infinity, -Infinity, "3", null, undefined, true]) {
  test(`addition rejects invalid count ${String(cardCount)} without changing the draft`, () => {
    const draft = Object.freeze({ ...selectionDraft([]), cardCount });
    assert.strictEqual(addChosenCard(draft, deck, "17"), draft);
  });
}

for (const [chosenCardIds, cardCount] of [
  [["17", "2", "10"], 3],
  [["17", "2", "10"], 1],
]) {
  test(`addition leaves a ${chosenCardIds.length}-card selection unchanged at count ${cardCount}`, () => {
    const draft = selectionDraft(chosenCardIds, cardCount);
    assert.strictEqual(addChosenCard(draft, deck, "3"), draft);
  });
}

test("addition rejects duplicate, unknown and mismatched-deck identities", () => {
  const draft = selectionDraft(["17"]);
  assert.strictEqual(addChosenCard(draft, deck, "17"), draft);
  assert.strictEqual(addChosenCard(draft, deck, "unknown"), draft);
  const otherDeck = Object.freeze({ ...deck, id: "other-deck" });
  assert.strictEqual(addChosenCard(draft, otherDeck, "2"), draft);
});

for (const cardId of [17, null, undefined, true, {}, ["17"]]) {
  test(`selection operations reject non-string ID ${JSON.stringify(cardId)}`, () => {
    const draft = selectionDraft(["17"]);
    assert.strictEqual(addChosenCard(draft, deck, cardId), draft);
    assert.strictEqual(removeChosenCard(draft, cardId), draft);
  });
}

test("addition requires strict card-ID membership rather than string coercion", () => {
  const numericDeck = Object.freeze({
    id: deck.id,
    cards: Object.freeze([Object.freeze({ id: 17, name: "Numeric ID" })]),
  });
  const draft = selectionDraft([]);
  assert.strictEqual(addChosenCard(draft, numericDeck, "17"), draft);
});

for (const [cardId, expected] of [
  ["17", ["2", "10"]],
  ["2", ["17", "10"]],
  ["10", ["17", "2"]],
]) {
  test(`removal of ${cardId} preserves the remaining relative order`, () => {
    assertSelectionTransition(populatedDraft(), (draft) => removeChosenCard(draft, cardId), expected);
  });
}

test("removing the only card creates an empty selection", () => {
  assertSelectionTransition(selectionDraft(["17"]), (draft) => removeChosenCard(draft, "17"), []);
});

test("absent removal returns the original draft", () => {
  const draft = populatedDraft();
  assert.strictEqual(removeChosenCard(draft, "unknown"), draft);
  const empty = selectionDraft([]);
  assert.strictEqual(removeChosenCard(empty, "17"), empty);
});

for (const cardCount of [1, 0, 8, 1.5, NaN, "3", null, undefined]) {
  test(`removal remains available when count is ${String(cardCount)}`, () => {
    const draft = Object.freeze({ ...populatedDraft(), cardCount });
    assertSelectionTransition(draft, (value) => removeChosenCard(value, "2"), ["17", "10"]);
  });
}

for (const [cardId, direction, expected] of [
  ["17", 1, ["2", "17", "10"]],
  ["2", -1, ["2", "17", "10"]],
  ["2", 1, ["17", "10", "2"]],
  ["10", -1, ["17", "10", "2"]],
]) {
  test(`moving ${cardId} by ${direction} swaps only adjacent identities`, () => {
    assertSelectionTransition(
      populatedDraft(),
      (draft) => moveChosenCard(draft, cardId, direction),
      expected,
    );
  });
}

for (const [ids, cardId, direction] of [
  [["17", "2", "10"], "17", -1],
  [["17", "2", "10"], "10", 1],
  [[], "17", -1],
  [[], "17", 1],
  [["17"], "17", -1],
  [["17"], "17", 1],
]) {
  test(`moving ${cardId} by ${direction} in ${JSON.stringify(ids)} respects boundaries`, () => {
    const draft = selectionDraft(ids);
    assert.strictEqual(moveChosenCard(draft, cardId, direction), draft);
  });
}

for (const cardId of ["unknown", "", 17, null, undefined, true, {}, ["17"]]) {
  test(`movement rejects absent or invalid ID ${JSON.stringify(cardId)}`, () => {
    const draft = populatedDraft();
    for (const direction of [-1, 1]) {
      assert.strictEqual(moveChosenCard(draft, cardId, direction), draft);
    }
  });
}

test("movement with omitted arguments leaves the draft unchanged", () => {
  const draft = populatedDraft();
  assert.strictEqual(moveChosenCard(draft), draft);
  assert.strictEqual(moveChosenCard(draft, "2"), draft);
});

for (const direction of [
  "-1", "1", 0, 2, -2, 1.5, NaN, Infinity, -Infinity, null, undefined, true, false,
]) {
  test(`movement rejects direction ${typeof direction} ${String(direction)}`, () => {
    const draft = populatedDraft();
    assert.strictEqual(moveChosenCard(draft, "2", direction), draft);
  });
}

test("movement preserves every choice after count is reduced below selection length", () => {
  const draft = Object.freeze(changeDraftCount(populatedDraft(), 1));
  assertSelectionTransition(draft, (value) => moveChosenCard(value, "10", -1), ["17", "10", "2"]);
});

test("movement is independent of selection mode", () => {
  assertSelectionTransition(populatedDraft("random"), (draft) => moveChosenCard(draft, "17", 1), [
    "2",
    "17",
    "10",
  ]);
});

test("re-adding a removed card appends it at the tail", () => {
  const removed = removeChosenCard(populatedDraft(), "2");
  assertSelectionTransition(removed, (draft) => addChosenCard(draft, deck, "2"), ["17", "10", "2"]);
});
