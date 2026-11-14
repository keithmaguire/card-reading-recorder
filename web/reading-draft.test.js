import test from "node:test";
import assert from "node:assert/strict";

import {
  changeDraftCount,
  changeDraftDeck,
  changeSelectionMode,
  createReadingDraft,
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
