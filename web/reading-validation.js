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
