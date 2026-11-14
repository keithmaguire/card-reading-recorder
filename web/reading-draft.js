// Setup-only state; not a saved reading. Transitions expect valid inputs.
export function createReadingDraft() {
  return {
    question: "",
    deckId: "",
    cardCount: 3,
    selectionMode: "random",
    chosenCardIds: [],
    gallerySearch: "",
  };
}

export function changeSelectionMode(draft, selectionMode) {
  return { ...draft, selectionMode, chosenCardIds: [] };
}

export function changeDraftDeck(draft, deckId) {
  return { ...draft, deckId, chosenCardIds: [], gallerySearch: "" };
}

export function changeDraftCount(draft, cardCount) {
  return { ...draft, cardCount };
}
