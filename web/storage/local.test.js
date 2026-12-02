import test from 'node:test';
import assert from 'node:assert/strict';
import { readingStorageContract } from './contract-tests.js';
import { createLocalReadingStorage } from './local.js';
const key = 'card_reader_readings';
function fixture(raw) {
  const data = new Map(raw === undefined ? [] : [[key, raw]]);
  const failures = { get: false, set: false, getter: false };
  let writes = 0;
  const storage = createLocalReadingStorage(() => {
    if (failures.getter) throw Error('getter blocked');
    return {
      getItem(k) { if (failures.get) throw Error('read blocked'); return data.get(k) ?? null; },
      setItem(k, value) { if (failures.set) throw Error('quota'); writes++; data.set(k, value); },
    };
  });
  return { storage, data, failures, writes: () => writes };
}
readingStorageContract('local', () => fixture().storage);

test('legacy snapshots, numeric identifiers, opaque fields and unrenderable rows survive updates/reload', async () => {
  const rows = [null, { id: 123, cards: [{ unknown: 3 }], future: { a: 7 } }, { noId: true }, { id: 'other', untouched: true }];
  const f = fixture(JSON.stringify(rows));
  assert.deepEqual(await f.storage.list(), rows);
  assert.equal(f.writes(), 0);
  assert.equal((await f.storage.get('123')).id, 123);
  await f.storage.save({ id: '123', interpretation: 'new' });
  rows[1].interpretation = 'new';
  assert.deepEqual(JSON.parse(f.data.get(key)), rows);
  await f.storage.remove('other');
  rows.pop();
  assert.deepEqual(await createLocalReadingStorage(() => ({ getItem: k => f.data.get(k) ?? null })).list(), rows);
});

for (const raw of ['{', 'null', '{}', '3', '"text"']) {
  test(`malformed history ${raw} rejects every operation without overwriting`, async () => {
    const f = fixture(raw);
    for (const action of [() => f.storage.list(), () => f.storage.get('r'), () => f.storage.save({ id: 'r' }), () => f.storage.remove('r')]) await assert.rejects(action());
    assert.equal(f.data.get(key), raw);
    assert.equal(f.writes(), 0);
  });
}
for (const failure of ['getter', 'get', 'set']) {
  test(`${failure} failure rejects; recovery reads current durable history, never stale UI`, async () => {
    const original = JSON.stringify([{ id: 'old', future: 1 }]);
    const f = fixture(original);
    f.failures[failure] = true;
    if (failure !== 'set') await assert.rejects(f.storage.list());
    await assert.rejects(f.storage.save({ id: 'new' }));
    await assert.rejects(f.storage.remove('old'));
    assert.equal(f.data.get(key), original);
    f.failures[failure] = false;
    await f.storage.save({ id: 'new' });
    assert.deepEqual(await f.storage.list(), [{ id: 'new' }, { id: 'old', future: 1 }]);
  });
}
test('invalid/lossy serialization and ambiguous IDs reject without writes', async () => {
  const f = fixture('[{"id":"old"}]');
  const cycle = {}; cycle.self = cycle;
  for (const value of [undefined, NaN, Infinity, () => {}, Symbol('x'), 1n, cycle]) {
    await assert.rejects(f.storage.save({ id: 'new', value }));
    assert.equal(f.data.get(key), '[{"id":"old"}]');
  }
  f.data.set(key, '[{"id":"r"},{"id":"r","future":1}]');
  for (const action of [() => f.storage.get('r'), () => f.storage.save({ id: 'r', interpretation: 'x' }), () => f.storage.remove('r')]) await assert.rejects(action(), /Ambiguous/);
  assert.equal(f.writes(), 0);
});
test('concurrent invocations preserve different readings and missing removal does not write', async () => {
  const f = fixture();
  await Promise.all([f.storage.save({ id: 'a' }), f.storage.save({ id: 'b' })]);
  assert.deepEqual(await f.storage.list(), [{ id: 'b' }, { id: 'a' }]);
  const writes = f.writes();
  assert.equal(await f.storage.remove('absent'), false);
  assert.equal(f.writes(), writes);
});
