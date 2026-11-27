import test from 'node:test';
import assert from 'node:assert/strict';
import { saveInterpretation } from './saved-interpretation.js';
import { createInterpretationEditor, textareaText } from './saved-interpretation.js';
import { createReadingStorage } from './reading-storage.js';
import { normalizeStoredReadings, buildReadingPayload, buildArchivePayload } from './app-core.js';
import { parseReadingImport, planReadingImport } from './reading-import.js';
const snapshot = () => ({ id: 'r', createdAt: '2020-01-01T00:00:00.000Z', question: 'q', deckId: 'd', deckLabel: 'D', cardCount: 1, cards: [{ id: 'c', name: 'C', filename: 'c.jpg', imagePath: '/c.jpg', position: 1 }], interpretation: 'old' });
const timestamp = '2026-02-03T04:05:06.789Z';
test('real storage success/reload, empty edit, immutable snapshot and no-op', () => {
  const values = new Map();
  const storage = createReadingStorage(() => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }));
  storage.load();
  const original = snapshot();
  const result = saveInterpretation([original], 'r', '', next => storage.saveReadings(next), () => timestamp);
  assert.equal(result.ok, true);
  const edited = result.readings[0];
  assert.deepEqual(edited, { ...original, interpretation: '', editTimestamps: [timestamp] });
  assert.deepEqual(normalizeStoredReadings(storage.load().readings), [edited]);
  assert.deepEqual(original, snapshot());
  assert.equal(saveInterpretation(result.readings, 'r', '', () => { throw Error('must not write'); }).changed, false);
  for (const payload of [buildReadingPayload(edited), buildArchivePayload([edited], [edited.id])]) assert.deepEqual(parseReadingImport(payload.jsonContent), [edited]);
  assert.equal(planReadingImport([original], [edited]).conflicts.length, 1);
});
test('failed real storage preserves original; retry appends only once and CR Unicode survives', () => {
  let blocked = true;
  const storage = createReadingStorage(() => ({ getItem: () => null, setItem() { if (blocked) throw Error('quota'); } }));
  storage.load();
  const original = snapshot(), readings = [original], input = '\r雪<script>\n𝄞';
  assert.equal(saveInterpretation(readings, 'r', input, next => storage.saveReadings(next)).ok, false);
  assert.deepEqual(original, snapshot());
  blocked = false;
  const result = saveInterpretation(readings, 'r', input, next => storage.saveReadings(next), () => timestamp);
  assert.deepEqual(result.readings[0].editTimestamps, [timestamp]);
  assert.equal(parseReadingImport(buildReadingPayload(result.readings[0]).jsonContent)[0].interpretation, input);
});
test('textarea no-op never persists or dates; edited mixed breaks roundtrip every JSON export', () => {
  const original = { ...snapshot(), interpretation: '雪𝄞\rfirst\r\nsecond\nlast😀' };
  const readings = [original];
  const editor = createInterpretationEditor(original.interpretation);
  assert.equal(saveInterpretation(readings, 'r', editor.input(textareaText(original.interpretation)), () => { throw Error('no write'); }, () => { throw Error('no clock'); }).changed, false);
  const input = editor.input('雪𝄞!\nfirst\nsecond\nlast😀');
  const result = saveInterpretation(readings, 'r', input, () => ({ ok: true }), () => timestamp);
  const edited = result.readings[0];
  assert.deepEqual(edited, { ...original, interpretation: '雪𝄞!\rfirst\r\nsecond\nlast😀', editTimestamps: [timestamp] });
  for (const payload of [buildReadingPayload(edited), buildArchivePayload([edited], ['r'])]) {
    assert.deepEqual(parseReadingImport(payload.jsonContent), [edited]);
    assert.ok(payload.textContent.includes(edited.interpretation));
  }
  assert.deepEqual(normalizeStoredReadings([edited]), [edited]);
});
test('strict optional audit validation and old property absence', () => {
  const original = snapshot();
  assert.equal(Object.hasOwn(normalizeStoredReadings([original])[0], 'editTimestamps'), false);
  for (const value of [null, {}, ['bad'], ['2026-02-30T00:00:00.000Z'], [timestamp, 1], ['2026-01-01']]) {
    const bad = { ...original, editTimestamps: value };
    assert.throws(() => parseReadingImport(JSON.stringify({ version: '1.0', reading: bad })));
    assert.deepEqual(normalizeStoredReadings([bad]), []);
  }
  const a = { ...original, editTimestamps: [timestamp] };
  assert.equal(planReadingImport([a], [{ ...a, editTimestamps: [] }]).conflicts.length, 1);
});
