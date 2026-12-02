import test from "node:test";
import assert from "node:assert/strict";
import { createReadingStorage } from "./reading-storage.js";

test("guarded preference getter, reads and quota writes return explicit failures", () => {
  const blocked = () => { throw new Error("SecurityError"); };
  for (const getStorage of [blocked, () => ({ getItem: blocked, setItem: blocked })]) {
    const storage = createReadingStorage(getStorage);
    assert.deepEqual(storage.load().errors, ["defaults", "cachedDecks"]);
    assert.deepEqual(storage.load().defaults, { deckId: "", cardCount: 3 });
    for (const method of ["saveDefaults", "saveCachedDecks"]) assert.equal(storage[method]([]).ok, false);
  }
});

test("null, malformed and wrong-shape defaults fall back without accepting invalid state", () => {
  for (const raw of ["null", "[]", '"text"', "3", "{", "{}", '{"deckId":"deck","cardCount":null}']) {
    const storage = createReadingStorage(() => ({ getItem: (key) => key === "card_reader_defaults" ? raw : null }));
    assert.deepEqual(storage.load().defaults, { deckId: "", cardCount: 3 });
    assert.deepEqual(storage.load().errors, ["defaults"]);
  }
});

test("preferences retain existing keys and JSON schema independently of history", () => {
  const values = new Map([['card_reader_readings', '{']]);
  const storage = createReadingStorage(() => ({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }));
  const defaults = { deckId: "deck", cardCount: 4 };
  assert.deepEqual(storage.load().errors, []);
  assert.deepEqual(storage.saveDefaults(defaults), { ok: true });
  assert.deepEqual(storage.saveCachedDecks(["deck"]), { ok: true });
  assert.equal(values.get('card_reader_readings'), '{');
  assert.deepEqual(storage.load(), { defaults, cachedDecks: ["deck"], errors: [] });
});
