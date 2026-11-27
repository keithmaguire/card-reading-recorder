// Keep access to the browser getter inside the guard: it can throw too.
export function createReadingStorage(getStorage = () => globalThis.localStorage) {
  const defaults = () => ({ deckId: "", cardCount: 3 });
  let historyReadable = true;
  function read(key, fallback, valid) {
    try {
      const raw = getStorage().getItem(key);
      if (raw === null) return { ok: true, value: fallback };
      const value = JSON.parse(raw);
      if (!valid(value)) throw new Error("Invalid stored data");
      return { ok: true, value };
    } catch (error) {
      return { ok: false, value: fallback, error };
    }
  }
  function write(key, value) {
    try {
      getStorage().setItem(key, JSON.stringify(value));
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  }
  return {
    load() {
      const loaded = {
        defaults: read("card_reader_defaults", defaults(), (value) => value !== null && !Array.isArray(value)
          && typeof value === "object" && typeof value.deckId === "string"
          && typeof value.cardCount === "number" && Number.isFinite(value.cardCount)),
        readings: read("card_reader_readings", [], Array.isArray),
        cachedDecks: read("card_reader_cached_decks", [], Array.isArray),
      };
      historyReadable = loaded.readings.ok;
      return {
        defaults: loaded.defaults.value,
        readings: loaded.readings.value,
        cachedDecks: loaded.cachedDecks.value,
        errors: Object.keys(loaded).filter((key) => !loaded[key].ok),
      };
    },
    loadDraft: () => read("card_reader_unfinished", null, (value) => value !== null && typeof value === "object"),
    saveDraft: (value) => write("card_reader_unfinished", value),
    clearDraft() {
      try { getStorage().removeItem("card_reader_unfinished"); return { ok: true }; }
      catch (error) { return { ok: false, error }; }
    },
    saveDefaults: (value) => write("card_reader_defaults", value),
    saveReadings: (value) => historyReadable
      ? write("card_reader_readings", value)
      : { ok: false, error: new Error("History could not be read. Reload successfully before saving or deleting readings.") },
    saveCachedDecks: (value) => write("card_reader_cached_decks", value),
  };
}
