import test from 'node:test';
import assert from 'node:assert/strict';
import { draftSnapshot, validateDraft, createDraftWriter } from './unfinished-draft.js';
import { createReadingStorage } from './reading-storage.js';
const card = { id: 'a', name: 'A', filename: 'a.jpg', imagePath: '/decks/d/a.jpg', position: 1 };
const decks = [{ id: 'd', cards: [card] }];
const draft = () => ({ question: 'Q', deckId: 'd', cardCount: 1, selectionMode: 'choose', chosenCardIds: ['a'], gallerySearch: '', drawnCards: [card], revealed: { 0: true }, interpretationText: 'Edited', interpretationDirty: true });
test('allowlist excludes authority and validates chosen draw order and content', () => {
  const snap = draftSnapshot({ ...draft(), pendingStart: {}, viewer: {}, startedReadingIdentity: 'evil' }, 'practice', 'draw');
  assert.equal('viewer' in snap, false);
  assert.equal(validateDraft(snap, decks).snapshot.interpretationText, 'Edited');
  for (const change of [{ version: 2 }, { cardCount: 8 }, { revealed: { 1: true } }, { chosenCardIds: [] }, { drawnCards: [] }, { origin: 'other' }, { interpretationDirty: 'true' }, { drawnCards: [{ ...card, imagePath: 'javascript:alert(1)' }] }]) {
    assert.equal(validateDraft({ ...snap, ...change }, decks), null);
  }
  assert.equal(validateDraft(null, decks), null);
  const unavailable = validateDraft(snap, []);
  assert.equal(unavailable.unavailable, true);
  assert.equal(unavailable.snapshot.question, 'Q');
  assert.equal(unavailable.snapshot.stage, 'setup');
  assert.deepEqual(unavailable.snapshot.drawnCards, []);
});
test('debounce coalesces snapshots, flush writes latest, cancellation prevents resurrection', () => {
  const callbacks = new Map(); let id = 0; const writes = [];
  const timers = { setTimeout(fn) { callbacks.set(++id, fn); return id; }, clearTimeout(key) { callbacks.delete(key); } };
  const writer = createDraftWriter((value) => { writes.push(value); return { ok: true }; }, timers);
  writer.schedule({ text: 'one' }); writer.schedule({ text: 'two' });
  assert.equal(callbacks.size, 1); writer.flush();
  assert.deepEqual(writes, [{ text: 'two' }]); assert.equal(callbacks.size, 0);
  writer.schedule({ text: 'abandoned' }); writer.cancel(); writer.flush();
  assert.equal(writes.length, 1);
});
test('guarded draft operations remain independent of unreadable-history gate', () => {
  const data = new Map([['card_reader_readings', '{']]);
  const storage = createReadingStorage(() => ({ getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) }));
  storage.load(); assert.equal(storage.saveReadings([]).ok, false);
  assert.equal(storage.saveDraft({ version: 1 }).ok, true);
  assert.equal(storage.loadDraft().value.version, 1);
  assert.equal(storage.clearDraft().ok, true);
  assert.equal(storage.loadDraft().value, null);
  const blocked = createReadingStorage(() => { throw Error('blocked'); });
  assert.equal(blocked.loadDraft().ok, false);
  assert.equal(blocked.saveDraft({}).ok, false);
  assert.equal(blocked.clearDraft().ok, false);
});
