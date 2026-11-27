import test from "node:test";
import assert from "node:assert/strict";
import { createReadingStorage } from "./reading-storage.js";

test("guarded getter, reads and quota writes return explicit failures", () => {
  const blocked = () => { throw new Error("SecurityError"); };
  for (const getStorage of [blocked, () => ({ getItem: blocked, setItem: blocked })]) {
    const storage = createReadingStorage(getStorage);
    assert.deepEqual(storage.load().errors, ["defaults", "readings", "cachedDecks"]);
    assert.deepEqual(storage.load().defaults, { deckId: "", cardCount: 3 });
    for (const method of ["saveReadings", "saveDefaults", "saveCachedDecks"]) {
      assert.equal(storage[method]([]).ok, false);
    }
  }
});

test("null, malformed and wrong-shape defaults fall back without accepting invalid state", () => {
  for (const raw of ["null", "[]", '"text"', "3", "{", "{}", '{"deckId":"deck","cardCount":null}']) {
    const storage = createReadingStorage(() => ({ getItem: (key) => key === "card_reader_defaults" ? raw : null }));
    assert.deepEqual(storage.load().defaults, { deckId: "", cardCount: 3 });
    assert.deepEqual(storage.load().errors, ["defaults"]);
  }
});

test("failed initial History read prevents destructive writes after storage recovers", () => {
  const original = JSON.stringify([{ id: "existing", question: "Preserve me" }]);
  const values = new Map([["card_reader_readings", original]]);
  let blocked = true;
  const storage = createReadingStorage(() => ({
    getItem(key) { if (blocked) throw new Error("Blocked"); return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  }));
  assert.ok(storage.load().errors.includes("readings"));
  blocked = false;
  assert.equal(storage.saveReadings([{ id: "new" }]).ok, false);
  assert.equal(values.get("card_reader_readings"), original);
  assert.equal(storage.load().readings[0].id, "existing");
  assert.equal(storage.saveReadings([{ id: "existing" }, { id: "new" }]).ok, true);
});

test("storage retains existing keys and JSON schema and reports successful writes", () => {
  const values = new Map();
  const storage = createReadingStorage(() => ({ getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }));
  const defaults = { deckId: "deck", cardCount: 4 };
  const readings = [{ id: "one", cards: [{ id: "two" }], version: 1 }];
  assert.deepEqual(storage.load().errors, []);
  assert.deepEqual(storage.saveDefaults(defaults), { ok: true });
  assert.deepEqual(storage.saveReadings(readings), { ok: true });
  assert.deepEqual(storage.saveCachedDecks(["deck"]), { ok: true });
  assert.deepEqual([...values.keys()], ["card_reader_defaults", "card_reader_readings", "card_reader_cached_decks"]);
  assert.deepEqual(storage.load(), { defaults, readings, cachedDecks: ["deck"], errors: [] });
});
