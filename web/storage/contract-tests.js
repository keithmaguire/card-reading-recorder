import test from 'node:test';
import assert from 'node:assert/strict';

// Future providers can reuse this suite with a fresh, empty isolated instance.
export function readingStorageContract(name, createStorage) {
  test(`${name}: asynchronous CRUD, ordering, patches and detached complete data`, async () => {
    const storage = createStorage();
    const empty = storage.list();
    assert.equal(typeof empty.then, 'function');
    assert.deepEqual(await empty, []);
    assert.equal(await storage.get('missing'), null);
    assert.equal(await storage.remove('missing'), false);
    const original = { id: 'r-1', createdAt: '2020-01-01T00:00:00.000Z',
      question: '雪𝄞\r\nQuestion', interpretation: '\rfirst\nlast',
      deckId: 'deck', deckLabel: 'Deck', cardCount: 1,
      cards: [{ id: 'c', name: 'C', unknown: { preserve: true } }],
      future: { array: [null, true, 7, 'text'] }, editTimestamps: [] };
    const saving = storage.save(original);
    assert.equal(typeof saving.then, 'function');
    assert.deepEqual(await saving, original);
    assert.deepEqual(await storage.get('r-1'), original);
    const second = { id: 'r-2', createdAt: '2021-01-01T00:00:00.000Z' };
    await storage.save(second);
    assert.deepEqual(await storage.list(), [second, original]);
    const changed = { ...original, interpretation: 'edited', editTimestamps: ['2026-01-01T00:00:00.000Z'] };
    assert.deepEqual(await storage.save({ id: 'r-1', interpretation: changed.interpretation, editTimestamps: changed.editTimestamps }), changed);
    assert.deepEqual(await storage.list(), [second, changed]);
    const fetched = await storage.get('r-1');
    fetched.future.array.push('do not persist');
    const listed = await storage.list();
    listed[1].cards[0].unknown.preserve = false;
    assert.deepEqual(await storage.get('r-1'), changed);
    assert.equal(await storage.remove('r-2'), true);
    assert.deepEqual(await storage.list(), [changed]);
    assert.equal(await storage.remove('r-2'), false);
    assert.equal(await storage.remove('r-1'), true);
    assert.deepEqual(await storage.list(), []);
    const invalid = storage.get('');
    assert.equal(typeof invalid.then, 'function');
    await assert.rejects(invalid);
    await assert.rejects(storage.save({ id: '' }));
    await assert.rejects(storage.remove(null));
  });
}
