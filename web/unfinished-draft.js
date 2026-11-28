import { MAX_INTERPRETATION_LENGTH, recoverCardPrefix } from './draft-card-names.js';
import { imageUrl, resourceUrl } from './deployment.js';

// Compare deployment-equivalent local paths without rewriting persisted cards.
function localDeckPath(path) {
  if (path === '') return '';
  if (!path.startsWith('/') || path.startsWith('//') || /[\\?#\u0000-\u001f\u007f]/.test(path)) return null;
  try {
    if (path.split('/').some((part) => {
      const decoded = decodeURIComponent(part);
      return decoded === '.' || decoded === '..' || /[\\/?#\u0000-\u001f\u007f]/.test(decoded);
    })) return null;
  } catch { return null; }
  const deployed = imageUrl(path);
  if (!deployed.startsWith(resourceUrl('decks/'))) return null;
  // Canonicalize only the comparison value, after rejecting unsafe segments.
  // Decode once so literal percent escapes never acquire a second meaning.
  try {
    return deployed.split('/').map((part) => encodeURIComponent(decodeURIComponent(part))).join('/');
  } catch { return null; }
}

// Deliberately separate from saved-history schemas and runtime authority.
export function draftSnapshot(draft, origin, stage) {
  const { question, deckId, cardCount, selectionMode, chosenCardIds,
    gallerySearch, interpretationText, interpretationDirty } = draft;
  return { version: 1, origin, stage, question, deckId, cardCount, selectionMode,
    chosenCardIds: [...chosenCardIds], gallerySearch, interpretationText, interpretationDirty,
    ...(Object.hasOwn(draft, 'cardNamesPrefix') ? { cardNamesPrefix: draft.cardNamesPrefix } : {}),
    drawnCards: stage === 'setup' ? [] : draft.drawnCards.map(({ id, name, filename, imagePath, position }) =>
      ({ id, name, filename, imagePath, position })), revealed: stage === 'setup' ? {} : { ...draft.revealed } };
}

export function validateDraft(value, decks) {
  const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const text = (v) => typeof v === 'string' && v.length <= 100000;
  if (!object(value) || value.version !== 1 || !['ordinary', 'practice'].includes(value.origin)
    || !['setup', 'draw'].includes(value.stage) || !text(value.question) || !text(value.deckId)
    || !Number.isInteger(value.cardCount) || value.cardCount < 1 || value.cardCount > 7
    || !['random', 'choose'].includes(value.selectionMode) || !text(value.gallerySearch)
    || typeof value.interpretationText !== 'string' || value.interpretationText.length > MAX_INTERPRETATION_LENGTH
    || typeof value.interpretationDirty !== 'boolean'
    || !Array.isArray(value.chosenCardIds) || value.chosenCardIds.length > 7
    || !value.chosenCardIds.every(text) || new Set(value.chosenCardIds).size !== value.chosenCardIds.length
    || !Array.isArray(value.drawnCards) || value.drawnCards.length > 7 || !object(value.revealed)) return null;
  const deck = decks.find((d) => d.id === value.deckId);
  const cards = value.drawnCards;
  if (!cards.every((c, i) => object(c) && ['id', 'name', 'filename', 'imagePath'].every((k) => text(c[k]))
    && c.position === i + 1 && localDeckPath(c.imagePath) !== null)
    || new Set(cards.map((c) => c.id)).size !== cards.length
    || !Object.entries(value.revealed).every(([key, v]) => /^(0|[1-6])$/.test(key) && Number(key) < cards.length && typeof v === 'boolean')) return null;
  if (value.stage === 'draw' && (!value.question.trim() || cards.length !== value.cardCount
    || (value.selectionMode === 'choose' && (value.chosenCardIds.length !== cards.length
      || cards.some((c, i) => c.id !== value.chosenCardIds[i] || value.revealed[i] !== true))))) return null;
  if (deck && (!value.chosenCardIds.every((id) => deck.cards.some((c) => c.id === id))
    || !cards.every((c) => deck.cards.some((known) => known.id === c.id && known.filename === c.filename && localDeckPath(known.imagePath) === localDeckPath(c.imagePath))))) return null;
  // Provenance controls replacement authority, never text recoverability.
  const prefix = recoverCardPrefix(value);
  const snapshot = draftSnapshot(value, value.origin, value.stage);
  // Bad optional provenance never grants authority over notes.
  snapshot.cardNamesPrefix = prefix;
  if (!deck) {
    snapshot.stage = 'setup';
    snapshot.drawnCards = [];
    snapshot.revealed = {};
    snapshot.chosenCardIds = [];
    snapshot.cardNamesPrefix = null;
  }
  return { snapshot, unavailable: !deck };
}

export function createDraftWriter(write, timers = globalThis) {
  let timer = null, pending = null, last = null;
  function cancel() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    pending = null;
    last = null;
  }
  function flush() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    if (pending === null) return;
    const value = pending;
    pending = null;
    const result = write(value);
    if (!result.ok) last = null;
  }
  return { cancel, flush, schedule(value) {
    const signature = JSON.stringify(value);
    if (signature === last) return;
    last = signature;
    pending = JSON.parse(signature);
    if (timer !== null) timers.clearTimeout(timer);
    timer = timers.setTimeout(flush, 250);
  } };
}
