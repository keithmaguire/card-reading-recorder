export function validateReadingInputs(draft, decks) {
  const errors = [];

  if (typeof draft?.question !== "string" || !draft.question.trim()) {
    errors.push("Enter a question with at least one non-whitespace character.");
  }

  const deck = Array.isArray(decks) && draft?.deckId != null && draft.deckId !== ""
    ? decks.find((candidate) => candidate && candidate.id === draft.deckId)
    : undefined;
  if (!deck) {
    errors.push("Select an available deck before starting the reading.");
  }

  const validCount = Number.isInteger(draft?.cardCount)
    && draft.cardCount >= 1
    && draft.cardCount <= 7;
  if (!validCount) {
    errors.push("Choose a whole-number card count from 1 through 7.");
  }

  if (deck && validCount) {
    const cards = Array.isArray(deck.cards) ? deck.cards : [];
    const identities = new Set(cards
      .filter((card) => typeof card?.id === "string" && card.id.length > 0)
      .map((card) => card.id));
    if (identities.size < draft.cardCount) {
      errors.push("This deck has too few distinct cards. Lower the card count or select another deck.");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateReadingSetup(draft, decks) {
  const { errors } = validateReadingInputs(draft, decks);

  if (draft?.selectionMode !== "random" && draft?.selectionMode !== "choose") {
    errors.push("Choose a selection mode: random or choose.");
  } else if (draft.selectionMode === "choose") {
    if (!Array.isArray(draft.chosenCardIds)) {
      errors.push("Choose cards using an array of card IDs.");
    } else {
      const chosenCardIds = draft.chosenCardIds;
      const validCount = Number.isInteger(draft.cardCount)
        && draft.cardCount >= 1
        && draft.cardCount <= 7;
      if (validCount && chosenCardIds.length < draft.cardCount) {
        errors.push("Too few cards selected. Choose exactly the requested card count.");
      }
      if (validCount && chosenCardIds.length > draft.cardCount) {
        errors.push("Too many cards selected. Remove cards to match the requested card count.");
      }

      const deck = Array.isArray(decks) && draft.deckId != null && draft.deckId !== ""
        ? decks.find((candidate) => candidate && candidate.id === draft.deckId)
        : undefined;
      const cards = Array.isArray(deck?.cards) ? deck.cards : [];
      const identities = new Set(cards
        .filter((card) => typeof card?.id === "string" && card.id.length > 0)
        .map((card) => card.id));
      const seen = new Set();
      for (const id of chosenCardIds) {
        if (typeof id !== "string" || id.length === 0) {
          errors.push("Every chosen card ID must be a nonempty string.");
          continue;
        }
        if (seen.has(id)) {
          errors.push("Duplicate cards selected. Choose distinct card IDs.");
        }
        seen.add(id);
        if (deck && !identities.has(id)) {
          errors.push("A chosen card is no longer available in the selected deck. Choose a card from that deck.");
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
