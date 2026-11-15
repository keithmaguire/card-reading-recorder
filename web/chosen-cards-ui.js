import { escapeHtml } from "./app-core.js";

/**
 * Render chosen-card setup without filtering, mutating state, or binding events.
 * visibleCards supplies gallery IDs only; all displayed metadata comes from deck.
 * Selection order always comes from draft.chosenCardIds, not gallery order.
 */
export function renderChosenCards(deck, draft, visibleCards = deck.cards) {
  const cardsById = new Map(deck.cards.map((card) => [card.id, card]));
  const chosenCards = draft.chosenCardIds
    .map((id) => cardsById.get(id))
    .filter(Boolean);
  const positions = new Map(chosenCards.map((card, index) => [card.id, index + 1]));
  const visibleIds = new Set(visibleCards.map((card) => card.id));
  const galleryCards = deck.cards.filter((card) => visibleIds.has(card.id));

  const gallery = galleryCards.map((card) => {
    const position = positions.get(card.id);
    const state = position ? `Selected position ${position}` : "Not selected";
    return `
      <button type="button" class="chosen-card" data-choose-card-id="${escapeHtml(card.id)}" aria-pressed="${Boolean(position)}" aria-label="${escapeHtml(card.name)} — ${state}">
        ${card.imagePath ? `<img class="chosen-card-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" loading="lazy" />` : '<span class="chosen-card-placeholder">Image unavailable</span>'}
        <span class="chosen-card-name">${escapeHtml(card.name)}</span>
        <span class="chosen-card-state">${state}</span>
      </button>
    `.trim();
  }).join("");

  const selection = chosenCards.map((card, index) => `
    <li class="chosen-selection-item" data-card-id="${escapeHtml(card.id)}">
      <span class="chosen-selection-name">Position ${index + 1}: ${escapeHtml(card.name)}</span>
      <button type="button" class="secondary" data-remove-chosen-card-id="${escapeHtml(card.id)}" aria-label="Remove ${escapeHtml(card.name)} from position ${index + 1}">Remove</button>
    </li>
  `.trim()).join("");

  return `
    <section class="chosen-cards" aria-label="Choose cards">
      <label for="chosen-search">Search cards
        <input id="chosen-search" type="search" value="${escapeHtml(draft.gallerySearch)}" aria-controls="chosen-gallery" aria-describedby="chosen-gallery-count" />
      </label>
      <p id="chosen-gallery-count" class="muted" role="status">Showing ${galleryCards.length} of ${deck.cards.length} cards.</p>
      <p id="chosen-gallery-help" class="muted">${chosenCards.length} of ${escapeHtml(draft.cardCount)} cards selected. Choose cards in reading order. Selected positions appear on each card; remove cards below.</p>
      <div id="chosen-gallery" class="chosen-gallery" aria-label="Cards in selected deck" aria-describedby="chosen-gallery-help">
        ${gallery || '<p class="chosen-no-results">No cards match your search.</p>'}
      </div>
      <h3 id="chosen-selection-heading">Selected cards</h3>
      ${chosenCards.length ? "" : '<p class="muted">No cards selected yet.</p>'}
      <ol id="chosen-selection" class="chosen-selection" aria-labelledby="chosen-selection-heading">${selection}</ol>
    </section>
  `.trim();
}
