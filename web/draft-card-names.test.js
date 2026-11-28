import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInterpretationDraft } from './app-core.js';
import { MAX_INTERPRETATION_LENGTH, copyCardNames, recoverCardPrefix, knownCardPrefixes } from './draft-card-names.js';
import { draftSnapshot, validateDraft } from './unfinished-draft.js';

const cards = ['雪𝄞\r\nCards (7):\n- 2. not a boundary', '[Face down]', '<img> & 😀'].map((name, i) => ({
  id: String(i), name, position: i + 1, filename: i + '.jpg', imagePath: '/decks/d/' + i + '.jpg',
}));
const draft = () => ({ question: 'Q', deckId: 'd', cardCount: 3, selectionMode: 'random', chosenCardIds: [], gallerySearch: '',
  drawnCards: cards, revealed: {}, interpretationText: buildInterpretationDraft(cards, {}), interpretationDirty: true });

test('exact prefix replacement preserves every authored byte for all reveal masks and repeated presses', () => {
  const body = '\r\n\rUnicode 雪𝄞😀\nCards (3):\r\n- 1. user\n\n';
  for (let mask = 0; mask < 8; mask++) {
    const d = draft();
    d.cardNamesPrefix = d.interpretationText;
    d.interpretationText += body;
    d.revealed = Object.fromEntries(cards.map((_, i) => [i, Boolean(mask & (1 << i))]));
    for (let press = 0; press < 3; press++) {
      const r = copyCardNames(d);
      assert.equal(r.text, buildInterpretationDraft(cards, d.revealed) + body);
      assert.equal(r.fallback, false);
      d.interpretationText = r.text; d.cardNamesPrefix = r.prefix;
    }
  }
});

test('legacy recovery enumerates known outputs only, including stale masks and hostile names', () => {
  for (const prefix of knownCardPrefixes(cards)) {
    const d = { ...draft(), interpretationText: prefix + 'Notes\r\nCards (1):\n- 1. body' };
    assert.equal(recoverCardPrefix(d), prefix);
    const snap = validateDraft(draftSnapshot(d, 'ordinary', 'draw'), [{ id: 'd', cards }]).snapshot;
    assert.equal(snap.cardNamesPrefix, prefix);
    assert.equal(copyCardNames(snap).text, draft().interpretationText + 'Notes\r\nCards (1):\n- 1. body');
  }
  assert.equal(knownCardPrefixes(Array(8).fill(cards[0])).length, 0);
  assert.ok(knownCardPrefixes(Array.from({ length: 7 }, (_, i) => ({ name: String(i) }))).length <= 128);
});

test('changed/removed/moved prefix, malicious metadata and body headers never authorize deletion', () => {
  for (const value of ['', 'Notes only', 'Cards (3):\n- 1. changed\n', 'Notes\n' + draft().interpretationText]) {
    for (const cardNamesPrefix of [null, 'Notes', { malicious: true }, draft().interpretationText]) {
      const d = { ...draft(), interpretationText: value, cardNamesPrefix };
      const r = copyCardNames(d);
      assert.equal(r.fallback, true);
      assert.equal(r.text, r.prefix + value);
      assert.equal(copyCardNames({ ...d, interpretationText: r.text, cardNamesPrefix: r.prefix }).text, r.text);
    }
  }
  const d = draft();
  d.cardNamesPrefix = null;
  assert.equal(copyCardNames(d).fallback, true); // tombstone must not re-infer
});

test('copy preflights total UTF-16 length for verified and uncontrolled text without mutation', () => {
  for (const managed of [true, false]) {
    for (const delta of [-1, 0, 1]) {
      const d = draft();
      const prefix = d.interpretationText;
      d.cardNamesPrefix = managed ? prefix : null;
      const body = '😀\r\n'.padEnd(MAX_INTERPRETATION_LENGTH - prefix.length + delta, 'x');
      d.interpretationText = (managed ? prefix : '') + body;
      const before = structuredClone(d);
      const result = copyCardNames(d);
      assert.deepEqual(d, before);
      if (delta > 0) assert.deepEqual(result, { refused: true });
      else {
        assert.equal(result.text, prefix + body);
        assert.equal(result.text.length, MAX_INTERPRETATION_LENGTH + delta);
      }
    }
  }
  const d = { ...draft(), interpretationText: 'x'.repeat(MAX_INTERPRETATION_LENGTH + 1), cardNamesPrefix: 'x'.repeat(MAX_INTERPRETATION_LENGTH + 1) };
  assert.deepEqual(copyCardNames(d), { refused: true });
});

test('ambiguous legacy boundaries fail closed, but exact persisted provenance disambiguates', () => {
  const d = { ...draft(), drawnCards: [{ name: '[Face down]\nextra', position: 1 }] };
  const short = buildInterpretationDraft(d.drawnCards, {});
  const long = buildInterpretationDraft(d.drawnCards, { 0: true });
  d.interpretationText = long + 'notes';
  assert.ok(long.startsWith(short));
  assert.equal(recoverCardPrefix(d), null);
  assert.equal(copyCardNames(d).text, short + long + 'notes');
  d.cardNamesPrefix = long;
  assert.equal(copyCardNames(d).text, short + 'notes');
});
