import { buildInterpretationDraft } from './app-core.js';

// Total source text, including any list; JavaScript UTF-16 code units.
export const MAX_INTERPRETATION_LENGTH = 1048576;

// No parsing of user text. Only complete outputs of the original formatter
// can confer authority, including names containing newlines or Cards headers.
export function knownCardPrefixes(cards) {
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > 7) return [];
  const prefixes = new Set();
  for (let mask = 0; mask < 2 ** cards.length; mask++) {
    prefixes.add(buildInterpretationDraft(cards, Object.fromEntries(cards.map((_, i) => [i, Boolean(mask & (1 << i))]))));
  }
  return [...prefixes];
}

export function recoverCardPrefix(draft) {
  const candidates = knownCardPrefixes(draft.drawnCards);
  if (Object.hasOwn(draft, 'cardNamesPrefix')) {
    // Null records lost authority: never re-infer text the user has edited.
    return typeof draft.cardNamesPrefix === 'string'
      && candidates.includes(draft.cardNamesPrefix)
      && draft.interpretationText.startsWith(draft.cardNamesPrefix) ? draft.cardNamesPrefix : null;
  }
  const matches = candidates.filter(prefix => draft.interpretationText.startsWith(prefix));
  return matches.length === 1 ? matches[0] : null;
}

export function copyCardNames(draft) {
  const prefix = recoverCardPrefix(draft);
  const next = buildInterpretationDraft(draft.drawnCards, draft.revealed);
  const replacedLength = prefix === null ? 0 : prefix.length;
  if (next.length + draft.interpretationText.length - replacedLength > MAX_INTERPRETATION_LENGTH) {
    return { refused: true };
  }
  return {
    text: next + draft.interpretationText.slice(replacedLength),
    prefix: next,
    replacedLength: prefix === null ? 0 : prefix.length,
    fallback: prefix === null,
  };
}
