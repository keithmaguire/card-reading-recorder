import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReadingImport, planReadingImport, createReadingImportController } from './reading-import.js';
import { createReadingStorage } from './reading-storage.js';
import { buildReadingPayload, buildArchivePayload, normalizeStoredReadings, parseRoute } from './app-core.js';
const snapshot = () => ({ id: 'r-1', createdAt: '2026-01-01T00:00:00Z', question: ' é\r\n<script>雪🦊 ', deckId: 'unavailable', deckLabel: 'Lost deck', cardCount: 1, cards: [{ id: 'c', name: 'Card', filename: 'c.jpg', imagePath: '/lost/c.jpg', position: 1 }], interpretation: 'Full\rtext\n𝄞' });
const encode = reading => JSON.stringify({ version: '1.0', reading });
test('real legacy producers roundtrip exact snapshots', () => {
  const reading = snapshot();
  assert.deepEqual(parseReadingImport(buildReadingPayload(reading).jsonContent), [reading]);
  assert.deepEqual(normalizeStoredReadings([reading]), [reading]);
  const ordered = { ...reading, cardCount: 2, cards: [{ ...reading.cards[0], id: 'second', position: 2 }, reading.cards[0]] };
  assert.deepEqual(parseReadingImport(encode(ordered))[0].cards, ordered.cards);
  assert.deepEqual(parseReadingImport(buildArchivePayload([reading], [reading.id]).jsonContent), [reading]);
});
test('HTML control characters and URL dot-segment IDs are rejected before persistence', () => {
  for (const id of ['.', '..', '\rbroken', 'null\u0000id', 'line\nid', 'tab\tid', 'del\u007f']) {
    assert.throws(() => parseReadingImport(encode({ ...snapshot(), id })), /Reading 1/);
  }
});
test('strict negative inputs and indexed atomic archive rejection', () => {
  for (const mutate of [r => r.cardCount = '1', r => r.cards.push(null), r => r.question = null,
    r => r.id = '', r => r.createdAt = 'bad', r => r.extra = true, r => r.cards[0].position = 1.5,
    r => r.cards[0].name = '', r => delete r.interpretation]) {
    const reading = snapshot(); mutate(reading); assert.throws(() => parseReadingImport(encode(reading)), /Reading 1/);
  }
  for (const imagePath of ['javascript:alert(1)', 'data:image/svg+xml,abc', 'file:///tmp/a', 'blob:x', '\tjavascript:x', 'java\nscript:x']) {
    const reading = snapshot(); reading.cards[0].imagePath = imagePath; assert.throws(() => parseReadingImport(encode(reading)));
  }
  for (const value of ['bad', '{}', '{"version":"2","readings":[]}', '{"version":"1.0","readings":[]}']) assert.throws(() => parseReadingImport(value));
  assert.throws(() => parseReadingImport(JSON.stringify({ version: '1.0', readings: [snapshot(), null, {}] })), /Reading 2:[\s\S]*Reading 3:/);
});
test('same-ID equality independent of key ordering; all conflicting intra-file variants excluded', () => {
  const a = snapshot(), b = { ...a, question: 'different' };
  assert.equal(planReadingImport([], [a, a]).added.length, 1);
  assert.equal(planReadingImport([a], [a]).identical.length, 1);
  const conflict = planReadingImport([], [a, a, b]);
  assert.equal(conflict.added.length, 0); assert.equal(conflict.conflicts.length, 3);
  assert.deepEqual(planReadingImport([a], [b]).readings, [a]);
});
test('controller recomputes at confirm, writes once before state; rejects stale reads', async () => {
  let readings = [], writes = 0, shown, resolve;
  const controller = createReadingImportController({ getReadings: () => readings, saveReadings(value) { writes++; assert.equal(readings.length, 1); return { ok: true }; }, setReadings: value => readings = value, active: () => true, show: value => shown = value });
  const old = controller.select({ text: () => new Promise(r => resolve = r) });
  await controller.select({ text: async () => encode(snapshot()) });
  resolve('invalid'); await old; assert.ok(shown.plan);
  readings = [snapshot()]; controller.confirm(); assert.equal(writes, 1); assert.equal(readings.length, 1);
  const stale = controller.select({ text: () => new Promise(r => resolve = r) }); controller.cancel();
  resolve(encode(snapshot())); await stale; controller.confirm(); assert.equal(writes, 1);
});
test('unreadable history and quota failure preserve state and draft through real adapter', async () => {
  for (const unreadable of [true, false]) {
    const values = new Map([['card_reader_unfinished', 'private draft']]); let attempts = 0, state = [];
    const storage = createReadingStorage(() => ({ getItem(key) { if (key === 'card_reader_readings' && unreadable) throw Error('blocked'); return values.get(key) ?? null; }, setItem() { attempts++; throw Error('quota'); } }));
    storage.load();
    const controller = createReadingImportController({ getReadings: () => state, saveReadings: storage.saveReadings, setReadings: value => state = value, show() {}, active: () => true });
    await controller.select({ text: async () => encode(snapshot()) }); controller.confirm();
    assert.deepEqual(state, []); assert.equal(attempts, unreadable ? 0 : 1); assert.equal(values.get('card_reader_unfinished'), 'private draft');
  }
});

test('accepted Unicode, whitespace and reserved identities survive reload and routing exactly', () => {
  for (const id of ['雪🦊', 'a/b?#%&', ' x ', '" onmouseover="alert(1)']) {
    const r = snapshot(); Object.assign(r, { id, deckId: ' 未知 ', deckLabel: ' 雪 ', createdAt: '2026-01-01T00:00:00Z' });
    Object.assign(r.cards[0], { id: ' 卡 ', name: ' Card 雪 ' });
    const imported = parseReadingImport(encode(r));
    const loaded = normalizeStoredReadings(JSON.parse(JSON.stringify(imported)));
    assert.deepEqual(loaded, [r]);
    assert.deepEqual(parseRoute(new URL('/reading/' + encodeURIComponent(id), 'https://fixture.invalid').pathname), { name: 'reading', readingId: id });
    assert.equal(planReadingImport(loaded, imported).identical.length, 1);
    assert.equal(planReadingImport(loaded, [{ ...r, question: 'changed' }]).conflicts.length, 1);
    assert.deepEqual(parseReadingImport(buildReadingPayload(loaded[0]).jsonContent), [r]);
  }
  for (const path of ['/reading/%', '/reading/%FF', '/reading/%E0%A4']) assert.deepEqual(parseRoute(path), { name: 'not-found' });
  const r = snapshot(); r.id = '\ud800'; assert.throws(() => parseReadingImport(encode(r)), /Reading 1/);
});
