import { escapeHtml } from "./app-core.js";
import { defaultOverlapRatio } from "./design/layout.js";

export function computeFittedStripLayout(params = {}) {
  const {
    containerWidth = 0,
    itemCount = 0,
    maxItemWidth = 0,
    minItemWidth = 0,
    maxOverlapRatio = defaultOverlapRatio,
    maxGap = 0,
  } = params;

  const widthAvailable = Math.max(0, Number(containerWidth) || 0);
  const count = Math.max(0, Number(itemCount) || 0);
  const capWidth = Math.max(0, Number(maxItemWidth) || 0);
  const floorWidth = Math.max(0, Number(minItemWidth) || 0);
  const overlapRatio = Math.max(0, Number(maxOverlapRatio) || 0);
  const gapCap = Math.max(0, Number(maxGap) || 0);

  if (!count || !widthAvailable) {
    return { itemWidth: 0, overlap: 0, gap: 0 };
  }

  if (count === 1) {
    return {
      itemWidth: roundLayoutValue(Math.min(capWidth || widthAvailable, widthAvailable)),
      overlap: 0,
      gap: 0,
    };
  }

  const totalAtMaxWidth = capWidth * count;
  if (totalAtMaxWidth <= widthAvailable) {
    const extraSpace = widthAvailable - totalAtMaxWidth;
    return {
      itemWidth: roundLayoutValue(capWidth),
      overlap: 0,
      gap: roundLayoutValue(Math.min(gapCap, extraSpace / (count - 1))),
    };
  }

  const overlapNeededAtMaxWidth = (totalAtMaxWidth - widthAvailable) / (count - 1);
  const maxAllowedOverlap = capWidth * overlapRatio;
  if (overlapNeededAtMaxWidth <= maxAllowedOverlap) {
    return {
      itemWidth: roundLayoutValue(capWidth),
      overlap: roundLayoutValue(overlapNeededAtMaxWidth),
      gap: 0,
    };
  }

  const fittedWidth = widthAvailable / (count - overlapRatio * (count - 1));
  const itemWidth = Math.max(floorWidth, fittedWidth);
  const overlap = itemWidth * overlapRatio;
  const totalWidth = itemWidth * count - overlap * (count - 1);

  if (totalWidth <= widthAvailable + 0.5) {
    return {
      itemWidth: roundLayoutValue(itemWidth),
      overlap: roundLayoutValue(overlap),
      gap: 0,
    };
  }

  return {
    itemWidth: roundLayoutValue(fittedWidth),
    overlap: roundLayoutValue(fittedWidth * overlapRatio),
    gap: 0,
  };
}

function roundLayoutValue(value) {
  return Math.round(value * 100) / 100;
}

export function renderDeckTile(deck, options = {}) {
  const {
    selected = false,
    dataAttribute = "data-deck-id",
    detail = "compact",
    metaItems = [],
    interactive = true,
  } = options;

  const previewImg = deck.cards[0]?.imagePath || deck.cardback || "";
  const previewAlt = deck.cards[0]?.name ? escapeHtml(deck.cards[0].name) : "";
  const isDetailed = detail === "full";
  const description = deck.description ? `<span class="deck-tile-description">${escapeHtml(deck.description)}</span>` : "";
  const meta = metaItems.filter(Boolean)
    .map((item) => `<span class="deck-tile-badge">${escapeHtml(item)}</span>`)
    .join("");

  const tag = interactive ? "button" : "div";
  const interactionAttrs = interactive
    ? `${dataAttribute}="${escapeHtml(deck.id)}" type="button" aria-pressed="${selected}"`
    : "";

  return `
    <${tag} class="deck-tile deck-tile--${isDetailed ? "full" : "compact"}${selected ? " selected" : ""}" ${interactionAttrs}>
      <span class="deck-tile-frame">
        ${previewImg ? `<img class="deck-tile-thumb" src="${escapeHtml(previewImg)}" alt="${previewAlt}" loading="lazy" />` : "<span class='deck-tile-placeholder'>No preview</span>"}
      </span>
      <span class="deck-tile-copy">
        <span class="deck-tile-name">${escapeHtml(deck.label)}</span>
        ${isDetailed ? description : ""}
        ${isDetailed && meta ? `<span class="deck-tile-meta">${meta}</span>` : ""}
      </span>
    </${tag}>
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
    showFaceDownInstruction = true,
  } = options;

  const count = Math.max(cards.length, 1);
  const slots = cards.length > 0
    ? cards.map((card, idx) => renderCardSlot({
      card,
      deckCardback,
      isRevealed: forceFaceUp || Boolean(revealedMap[idx]),
      interactiveAttribute: interactiveAttribute ? `${interactiveAttribute}="${idx}"` : "",
      asButton: interactiveFaceUp || !forceFaceUp,
      showFaceDownInstruction,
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
    showFaceDownInstruction = true,
  } = params;

  const tag = asButton ? "button" : "div";
  const attrs = asButton
    ? ` type="button" class="card-slot${isRevealed ? " revealed" : ""}" ${interactiveAttribute}`.trim()
    : ` class="card-slot${isRevealed ? " revealed" : ""}"`;

  const faceDownTitle = "Face Down";
  const faceDownSubtitle = "Tap to reveal";
  const revealedTitle = "";
  const revealedSubtitle = escapeHtml(card.name || "Untitled card");

  return `
    <${tag} ${attrs}>
      <div class="card-inner">
        <div class="card-face card-face-back">
          <div class="card-slot-media">
            ${deckCardback ? `<img class="card-image" src="${escapeHtml(deckCardback)}" alt="Card back" loading="lazy" />` : "<div class='card-slot-placeholder'>Face Down</div>"}
          </div>
          ${showFaceDownInstruction ? `
          <div class="card-slot-meta">
            <span class="card-slot-index">${faceDownTitle}</span>
            <span class="card-slot-name">${faceDownSubtitle}</span>
          </div>` : ""}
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
