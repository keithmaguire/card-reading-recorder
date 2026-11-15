import { escapeHtml } from "./app-core.js";

/** Derived gallery only: never search IDs, image paths, or the ordered selection. */
export function filterChosenCards(deck, search) {
  const query = search.toLowerCase();
  return deck.cards.filter((card) => card.name.toLowerCase().includes(query));
}

/** Render the replaceable gallery and count without touching setup controls. */
export function renderChosenGallery(deck, draft, visibleCards = filterChosenCards(deck, draft.gallerySearch)) {
  const deckIds = new Set(deck.cards.map((card) => card.id));
  const positions = new Map(draft.chosenCardIds.filter((id) => deckIds.has(id)).map((id, index) => [id, index + 1]));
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

  return {
    html: gallery || '<p class="chosen-no-results">No cards match your search.</p>',
    count: `Showing ${galleryCards.length} of ${deck.cards.length} cards.`,
  };
}

/** Selection order always comes from the draft, independently of the gallery. */
export function renderChosenSelection(deck, draft) {
  const cardsById = new Map(deck.cards.map((card) => [card.id, card]));
  const chosenCards = draft.chosenCardIds.map((id) => cardsById.get(id)).filter(Boolean);
  const selection = chosenCards.map((card, index) => `
    <li class="chosen-selection-item" data-card-id="${escapeHtml(card.id)}">
      <span class="chosen-selection-name">Position ${index + 1}: ${escapeHtml(card.name)}</span>
      <button type="button" class="secondary" data-move-chosen-card-id="${escapeHtml(card.id)}" data-move-offset="-1" aria-label="Move ${escapeHtml(card.name)} earlier from position ${index + 1}"${index === 0 ? " disabled" : ""}>Earlier</button>
      <button type="button" class="secondary" data-move-chosen-card-id="${escapeHtml(card.id)}" data-move-offset="1" aria-label="Move ${escapeHtml(card.name)} later from position ${index + 1}"${index === chosenCards.length - 1 ? " disabled" : ""}>Later</button>
      <button type="button" class="secondary" data-remove-chosen-card-id="${escapeHtml(card.id)}" aria-label="Remove ${escapeHtml(card.name)} from position ${index + 1}">Remove</button>
    </li>
  `.trim()).join("");

  return {
    html: selection,
    empty: chosenCards.length ? "" : "No cards selected yet.",
    help: `${chosenCards.length} of ${draft.cardCount} cards selected. Choose cards in reading order. Selected positions appear on each card; move cards earlier or later, or remove them below.`,
  };
}

export function renderChosenCards(deck, draft, visibleCards) {
  const gallery = renderChosenGallery(deck, draft, visibleCards);
  const selection = renderChosenSelection(deck, draft);
  return `
    <section class="chosen-cards" aria-label="Choose cards">
      <label for="chosen-search">Search cards
        <input id="chosen-search" type="search" value="${escapeHtml(draft.gallerySearch)}" aria-controls="chosen-gallery" aria-describedby="chosen-gallery-count" />
      </label>
      <p id="chosen-gallery-count" class="muted" role="status">${gallery.count}</p>
      <p id="chosen-gallery-help" class="muted">${escapeHtml(selection.help)}</p>
      <div id="chosen-gallery" class="chosen-gallery" role="group" aria-label="Cards in selected deck" aria-describedby="chosen-gallery-help">
        ${gallery.html}
      </div>
      <h3 id="chosen-selection-heading">Selected cards</h3>
      <p id="chosen-selection-empty" class="muted">${selection.empty}</p>
      <ol id="chosen-selection" class="chosen-selection" aria-labelledby="chosen-selection-heading">${selection.html}</ol>
    </section>
  `.trim();
}
