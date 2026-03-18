import { escapeHtml } from "./app-core.js";

export function renderDeckTile(deck, options = {}) {
  const {
    selected = false,
    dataAttribute = "data-deck-id",
  } = options;

  const previewImg = deck.cards[0]?.imagePath || deck.cardback || "";
  const previewAlt = deck.cards[0]?.name ? escapeHtml(deck.cards[0].name) : "";

  return `
    <button class="deck-tile${selected ? " selected" : ""}" ${dataAttribute}="${escapeHtml(deck.id)}" type="button" aria-pressed="${selected}">
      <span class="deck-tile-frame">
        ${previewImg ? `<img class="deck-tile-thumb" src="${escapeHtml(previewImg)}" alt="${previewAlt}" loading="lazy" />` : "<span class='deck-tile-placeholder'>No preview</span>"}
      </span>
      <span class="deck-tile-name">${escapeHtml(deck.label)}</span>
    </button>
  `.trim();
}

export function renderCardGrid(cards, options = {}) {
  const {
    deckCardback = "",
    revealedMap = {},
    forceFaceUp = false,
    interactiveAttribute = "",
    gridClass = "",
    emptyLabel = "No cards",
    interactiveFaceUp = false,
  } = options;

  const count = Math.max(cards.length, 1);
  const slots = cards.length > 0
    ? cards.map((card, idx) => renderCardSlot({
      card,
      deckCardback,
      isRevealed: forceFaceUp || Boolean(revealedMap[idx]),
      interactiveAttribute: interactiveAttribute ? `${interactiveAttribute}="${idx}"` : "",
      asButton: interactiveFaceUp || !forceFaceUp,
    })).join("")
    : `<div class="card-slot card-slot--empty"><div class="card-slot-empty">${escapeHtml(emptyLabel)}</div></div>`;

  return `<div class="cards ${escapeHtml(gridClass)}" style="--draw-card-count:${count}">${slots}</div>`.trim();
}

export function renderCardSlot(params) {
  const {
    card,
    deckCardback = "",
    isRevealed = false,
    interactiveAttribute = "",
    asButton = false,
  } = params;

  const tag = asButton ? "button" : "div";
  const attrs = asButton
    ? ` type="button" class="card-slot${isRevealed ? " revealed" : ""}" ${interactiveAttribute}`.trim()
    : ` class="card-slot${isRevealed ? " revealed" : ""}"`;

  const faceDownTitle = card.position ? `Card ${escapeHtml(card.position)}` : "Face Down";
  const faceDownSubtitle = "Tap to reveal";
  const revealedTitle = card.position ? `Card ${escapeHtml(card.position)}` : "";
  const revealedSubtitle = escapeHtml(card.name || "Untitled card");

  return `
    <${tag} ${attrs}>
      <div class="card-inner">
        <div class="card-face card-face-back">
          <div class="card-slot-media">
            ${deckCardback ? `<img class="card-image" src="${escapeHtml(deckCardback)}" alt="Card back" loading="lazy" />` : "<div class='card-slot-placeholder'>Face Down</div>"}
          </div>
          <div class="card-slot-meta">
            <span class="card-slot-index">${faceDownTitle}</span>
            <span class="card-slot-name">${faceDownSubtitle}</span>
          </div>
        </div>
        <div class="card-face card-face-front">
          <div class="card-slot-media">
            ${card.imagePath ? `<img class="card-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" loading="lazy" />` : "<div class='card-slot-placeholder'>Image unavailable</div>"}
          </div>
          <div class="card-slot-meta">
            ${revealedTitle ? `<span class="card-slot-index">${revealedTitle}</span>` : ""}
            <span class="card-slot-name">${revealedSubtitle}</span>
          </div>
        </div>
      </div>
    </${tag}>
  `.trim();
}
