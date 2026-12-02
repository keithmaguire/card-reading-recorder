import test from 'node:test';
import assert from 'node:assert/strict';
import { saveInterpretation } from './saved-interpretation.js';
import { createInterpretationEditor, textareaText } from './saved-interpretation.js';
import { createLocalReadingStorage } from './storage/local.js';
import { normalizeStoredReadings, buildReadingPayload, buildArchivePayload } from './app-core.js';
const decodeExport = content => { const json = JSON.parse(content); return json.readings || [json.reading]; };
const snapshot = () => ({ id: 'r', createdAt: '2020-01-01T00:00:00.000Z', question: 'q', deckId: 'd', deckLabel: 'D', cardCount: 1, cards: [{ id: 'c', name: 'C', filename: 'c.jpg', imagePath: '/c.jpg', position: 1 }], interpretation: 'old' });
const timestamp = '2026-02-03T04:05:06.789Z';
test('real storage success/reload, empty edit, immutable snapshot and no-op', async () => {
  const values = new Map();
  const storage = createLocalReadingStorage(() => ({ getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }));
  const original = snapshot();
  await storage.save(original);
  const result = await saveInterpretation([original], 'r', '', patch => storage.save(patch), () => timestamp);
  assert.equal(result.ok, true);
  const edited = result.readings[0];
  assert.deepEqual(edited, { ...original, interpretation: '', editTimestamps: [timestamp] });
  assert.deepEqual(normalizeStoredReadings(await storage.list()), [edited]);
  assert.deepEqual(original, snapshot());
  assert.equal((await saveInterpretation(result.readings, 'r', '', () => { throw Error('must not write'); })).changed, false);
  for (const payload of [buildReadingPayload(edited), buildArchivePayload([edited], [edited.id])]) assert.deepEqual(decodeExport(payload.jsonContent), [edited]);
});
test('failed real storage preserves original; retry appends only once and CR Unicode survives', async () => {
  let blocked = true;
  const storage = createLocalReadingStorage(() => ({ getItem: () => null, setItem() { if (blocked) throw Error('quota'); } }));
  const original = snapshot(), readings = [original], input = '\r雪<script>\n𝄞';
  await assert.rejects(saveInterpretation(readings, 'r', input, patch => storage.save(patch)), /quota/);
  assert.deepEqual(original, snapshot());
  blocked = false;
  const result = await saveInterpretation(readings, 'r', input, patch => storage.save(patch), () => timestamp);
  assert.deepEqual(result.readings[0].editTimestamps, [timestamp]);
  assert.equal(decodeExport(buildReadingPayload(result.readings[0]).jsonContent)[0].interpretation, input);
});
test('textarea no-op never persists or dates; edited mixed breaks roundtrip every prepared export', async () => {
  const original = { ...snapshot(), interpretation: '雪𝄞\rfirst\r\nsecond\nlast😀' };
  const readings = [original];
  const editor = createInterpretationEditor(original.interpretation);
  assert.equal((await saveInterpretation(readings, 'r', editor.input(textareaText(original.interpretation)), () => { throw Error('no write'); }, () => { throw Error('no clock'); })).changed, false);
  const input = editor.input('雪𝄞!\nfirst\nsecond\nlast😀');
  const result = await saveInterpretation(readings, 'r', input, async () => {}, () => timestamp);
  const edited = result.readings[0];
  assert.deepEqual(edited, { ...original, interpretation: '雪𝄞!\rfirst\r\nsecond\nlast😀', editTimestamps: [timestamp] });
  for (const payload of [buildReadingPayload(edited), buildArchivePayload([edited], ['r'])]) {
    assert.deepEqual(decodeExport(payload.jsonContent), [edited]);
    assert.ok(payload.textContent.includes(edited.interpretation));
  }
  assert.deepEqual(normalizeStoredReadings([edited]), [edited]);
});
test('strict optional audit validation and old property absence', () => {
  const original = snapshot();
  assert.equal(Object.hasOwn(normalizeStoredReadings([original])[0], 'editTimestamps'), false);
  for (const value of [null, {}, ['bad'], ['2026-02-30T00:00:00.000Z'], [timestamp, 1], ['2026-01-01']]) {
    const bad = { ...original, editTimestamps: value };
    assert.deepEqual(normalizeStoredReadings([bad]), []);
  }
});
