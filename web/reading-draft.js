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

export function addChosenCard(draft, deck, cardId) {
  if (
    typeof cardId !== "string" ||
    deck.id !== draft.deckId ||
    !deck.cards.some((card) => card.id === cardId) ||
    draft.chosenCardIds.includes(cardId) ||
    !Number.isInteger(draft.cardCount) ||
    draft.cardCount < 1 ||
    draft.cardCount > 7 ||
    draft.chosenCardIds.length >= draft.cardCount
  ) {
    return draft;
  }

  return { ...draft, chosenCardIds: [...draft.chosenCardIds, cardId] };
}

export function moveChosenCard(draft, cardId, direction) {
  if (typeof cardId !== "string" || (direction !== -1 && direction !== 1)) {
    return draft;
  }

  const index = draft.chosenCardIds.indexOf(cardId);
  const destination = index + direction;
  if (index === -1 || destination < 0 || destination >= draft.chosenCardIds.length) {
    return draft;
  }

  const chosenCardIds = [...draft.chosenCardIds];
  [chosenCardIds[index], chosenCardIds[destination]] = [
    chosenCardIds[destination],
    chosenCardIds[index],
  ];
  return { ...draft, chosenCardIds };
}

export function removeChosenCard(draft, cardId) {
  if (typeof cardId !== "string" || !draft.chosenCardIds.includes(cardId)) {
    return draft;
  }

  return {
    ...draft,
    chosenCardIds: draft.chosenCardIds.filter((id) => id !== cardId),
  };
}
