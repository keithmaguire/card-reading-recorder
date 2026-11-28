import { imageUrl } from "./deployment.js";
export const APP_ROUTES = {
  HOME: "/",
  NEW: "/new",
  PRACTICE: "/practice",
  DRAW: "/draw",
  BROWSE: "/browse",
  HISTORY: "/history",
  SETTINGS: "/settings",
};

export function clampCardCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(7, Math.floor(n)));
}

export function parseRoute(pathname) {
  if (pathname === APP_ROUTES.HOME) return { name: "home" };
  if (pathname === APP_ROUTES.NEW) return { name: "new" };
  if (pathname === APP_ROUTES.PRACTICE) return { name: "practice" };
  if (pathname === APP_ROUTES.DRAW) return { name: "draw" };
  if (pathname === APP_ROUTES.BROWSE) return { name: "browse" };
  if (pathname === APP_ROUTES.HISTORY) return { name: "history" };
  if (pathname === APP_ROUTES.SETTINGS) return { name: "settings" };

  const readingMatch = pathname.match(/^\/reading\/([^/]+)$/);
  if (readingMatch) {
    try { return { name: "reading", readingId: decodeURIComponent(readingMatch[1]) }; }
    catch { return { name: "not-found" }; }
  }

  return { name: "not-found" };
}

export function normalizeDeckDefinitions(rawDefs) {
  const defs = Array.isArray(rawDefs) ? rawDefs : [];
  return defs
    .filter((d) => d && d.id && d.manifestPath && d.basePath)
    .map((d) => ({
      id: String(d.id),
      label: String(d.label || d.id),
      manifestPath: String(d.manifestPath),
      basePath: String(d.basePath),
      cardback: String(d.cardback || ""),
    }));
}

function asString(value, fallback = "") {
  return typeof value === "string" ? value : (value == null ? fallback : String(value));
}

function normalizeCard(card, index) {
  if (!card || typeof card !== "object") return null;

  const name = asString(card.name);
  if (!name) return null;

  const position = Number.isFinite(Number(card.position))
    ? Math.max(1, Math.floor(Number(card.position)))
    : index + 1;

  return {
    id: asString(card.id || `${position}-${name}`),
    name,
    filename: asString(card.filename),
    imagePath: asString(card.imagePath),
    position,
  };
}

import { validEditTimestamps } from './saved-interpretation.js';

function normalizeReading(reading, deckLabelResolver) {
  if (!reading || typeof reading !== "object") return null;

  const id = asString(reading.id);
  const deckId = asString(reading.deckId);
  const createdAt = asString(reading.createdAt);
  if (!id || !deckId || !createdAt || Number.isNaN(Date.parse(createdAt))) return null;

  if (Object.hasOwn(reading, 'editTimestamps') && !validEditTimestamps(reading.editTimestamps)) return null;
  const cards = (Array.isArray(reading.cards) ? reading.cards : [])
    .map((card, index) => normalizeCard(card, index))
    .filter(Boolean);
  if (cards.length === 0) return null;

  const question = asString(reading.question);
  const cardCount = clampCardCount(reading.cardCount || cards.length);

  return {
    id,
    createdAt,
    question,
    deckId,
    deckLabel: asString(reading.deckLabel ?? deckLabelResolver(deckId)),
    cardCount,
    cards,
    interpretation: asString(reading.interpretation),
    ...(Object.hasOwn(reading, 'editTimestamps') ? { editTimestamps: [...reading.editTimestamps] } : {}),
  };
}

export function normalizeStoredReadings(rawReadings, deckLabelResolver = (deckId) => deckId) {
  if (!Array.isArray(rawReadings)) return [];

  return rawReadings
    .map((reading) => normalizeReading(reading, deckLabelResolver))
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

// Compare against a private identity captured only by a successful Start.
// Reveals and interpretation edits do not change the reading's identity.
export function readingRuntimeIdentity(draft) {
  if (!Array.isArray(draft?.drawnCards)) return null;
  const ids = draft.drawnCards.map((card) => card?.id);
  if (!ids.length || ids.length !== draft.cardCount
    || ids.some((id) => typeof id !== "string" || !id)
    || new Set(ids).size !== ids.length) return null;
  if (draft.selectionMode === "choose"
    && JSON.stringify(ids) !== JSON.stringify(draft.chosenCardIds)) return null;
  return JSON.stringify([
    draft.question, draft.deckId, draft.cardCount, draft.selectionMode, ids,
  ]);
}

export function createReadingFromDraft(draft, deckLabelResolver, nowIso = new Date().toISOString()) {
  return {
    id: `r-${Date.now()}`,
    createdAt: nowIso,
    question: asString(draft?.question).trim(),
    deckId: asString(draft?.deckId).trim(),
    deckLabel: asString(deckLabelResolver(asString(draft?.deckId).trim())).trim(),
    cardCount: clampCardCount(draft?.cardCount),
    cards: (Array.isArray(draft?.drawnCards) ? draft.drawnCards : []).map((card, index) => ({
      id: asString(card?.id || `card-${index + 1}`),
      name: asString(card?.name || `Card ${index + 1}`),
      filename: asString(card?.filename),
      imagePath: asString(card?.imagePath),
      position: Number.isFinite(Number(card?.position)) ? Number(card.position) : index + 1,
    })),
    interpretation: asString(draft?.interpretationText),
  };
}

export function buildReadingPayload(reading, options = {}) {
  if (!reading) return null;

  const origin = options.origin || defaultOrigin();
  const deckLabelResolver = options.deckLabelResolver || ((deckId) => deckId);
  const date = localDate(reading.createdAt);
  const resolvedDeckLabel = reading.deckLabel || deckLabelResolver(reading.deckId);
  const deckSlug = slugify(resolvedDeckLabel);
  const questionSlug = slugify(reading.question).slice(0, 36) || "untitled";
  const base = `reading-${date}-${deckSlug}-${questionSlug}`;
  const cardList = formatCardList(reading.cards);
  const interpretationPrefill = buildInterpretationPrefill(reading.cards);
  const omitCardsSection = asString(reading.interpretation).startsWith(interpretationPrefill);
  const imageList = reading.cards
    .map((card) => `- ${card.position}. ${card.name}: ${absoluteUrl(card.imagePath, origin)}`)
    .join("\n");
  const textSections = [
    "Question:",
    reading.question,
    "",
    "Deck:",
    resolvedDeckLabel,
  ];

  if (!omitCardsSection) {
    textSections.push(
      "",
      `Cards (${reading.cards.length}):`,
      cardList,
    );
  }

  textSections.push(
    "Interpretation:",
    reading.interpretation || "",
    "",
    "Created:",
    reading.createdAt,
  );

  for (const timestamp of reading.editTimestamps || []) textSections.push('Edited:', timestamp);
  const textContent = textSections.join("\n");

  return {
    shareTitle: `Reading - ${date} - ${resolvedDeckLabel}`,
    emailSubject: `Reading - ${date} - ${resolvedDeckLabel}`,
    textFilename: `${base}.txt`,
    jsonFilename: `${base}.json`,
    textContent,
    messageTextContent: textContent,
    jsonContent: JSON.stringify({
      version: "1.0",
      reading,
      cardImages: reading.cards.map((card) => ({
        position: card.position,
        name: card.name,
        imageUrl: absoluteUrl(card.imagePath, origin),
      })),
    }, null, 2),
    reading,
  };
}

export function buildInterpretationPrefill(cards = []) {
  const list = formatCardList(cards);
  return [
    `Cards (${Array.isArray(cards) ? cards.length : 0}):`,
    list || "- (none)",
    "",
  ].join("\n");
}

export function buildInterpretationDraft(cards = [], revealedMap = {}) {
  const safeCards = Array.isArray(cards) ? cards : [];
  const list = safeCards.map((card, index) => {
    const position = Number.isFinite(Number(card?.position)) ? Number(card.position) : index + 1;
    const revealed = Boolean(revealedMap?.[index]);
    const name = revealed ? asString(card?.name || `Card ${position}`) : "[Face down]";
    return `- ${position}. ${name}`;
  }).join("\n");

  return [
    `Cards (${safeCards.length}):`,
    list || "- (none)",
    "",
  ].join("\n");
}

export function formatCardList(cards = []) {
  return (Array.isArray(cards) ? cards : [])
    .map((card) => `- ${card.position}. ${card.name}`)
    .join("\n");
}

export function buildArchivePayload(readings, selectedIds = [], options = {}) {
  const deckLabelResolver = options.deckLabelResolver || ((deckId) => deckId);
  const nowIso = options.nowIso || new Date().toISOString();
  const selectedReadings = (Array.isArray(readings) ? readings : [])
    .filter((reading) => selectedIds.includes(reading.id));
  if (selectedReadings.length === 0) return null;

  const stamp = localTimestamp(nowIso);
  const header = [
    "Reading Archive",
    `Total Readings: ${selectedReadings.length}`,
    `Exported: ${nowIso}`,
    "",
  ];
  const blocks = selectedReadings.map((reading, index) => {
    const deckLabel = reading.deckLabel || deckLabelResolver(reading.deckId);
    const cards = reading.cards.map((card) => card.name).join(", ");
    return [
      "---",
      `Reading ${index + 1}`,
      `Date: ${reading.createdAt}`,
      ...(reading.editTimestamps || []).map(date => `Edited: ${date}`),
      `Deck: ${deckLabel}`,
      `Question: ${reading.question}`,
      `Cards: ${cards}`,
      "Interpretation:",
      reading.interpretation || "",
      "",
    ].join("\n");
  });

  return {
    shareTitle: `Reading Archive - ${localDate(nowIso)}`,
    emailSubject: `Reading Archive - ${localDate(nowIso)}`,
    textFilename: `reading-archive-${stamp}.txt`,
    jsonFilename: `reading-archive-${stamp}.json`,
    readings: selectedReadings,
    textContent: header.concat(blocks).join("\n"),
    jsonContent: JSON.stringify({
      version: "1.0",
      exportedAt: nowIso,
      totalReadings: selectedReadings.length,
      readings: selectedReadings,
    }, null, 2),
  };
}

export function sanitizeFilename(filename) {
  return asString(filename)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 96);
}

export function slugify(value) {
  return asString(value)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
}

export function absoluteUrl(path, origin = defaultOrigin()) {
  if (!path) return "";
  const resolved = imageUrl(path, origin);
  if (/^https?:\/\//i.test(resolved)) return resolved;
  return new URL(resolved, origin).toString();
}

function defaultOrigin() {
  return globalThis.location?.origin || "http://localhost";
}

export function localDate(isoValue) {
  const d = new Date(isoValue);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function localTimestamp(isoValue) {
  const d = new Date(isoValue);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}${m}${day}-${hh}${mm}`;
}

export function escapeHtml(value) {
  return asString(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
