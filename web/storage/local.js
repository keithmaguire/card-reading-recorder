const KEY = 'card_reader_readings';

// No cached history: every mutation reads the latest durable array first.
export function createLocalReadingStorage(getStorage = () => globalThis.localStorage) {
  function read() {
    const raw = getStorage().getItem(KEY);
    const readings = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(readings)) throw new Error('Invalid stored reading history');
    return readings;
  }
  function checkId(id) {
    if (typeof id !== 'string' || !id) throw new TypeError('A nonempty reading id is required');
  }
  function indexOf(readings, id) {
    const matches = readings.flatMap((reading, index) =>
      reading?.id != null && String(reading.id) === id ? [index] : []);
    if (matches.length > 1) throw new Error('Ambiguous reading id');
    return matches[0] ?? -1;
  }
  // Reject values JSON would silently discard or change instead of corrupting data.
  function serialize(value) {
    return JSON.stringify(value, (_key, item) => {
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol'
        || (typeof item === 'number' && !Number.isFinite(item))) {
        throw new TypeError('Reading data must be JSON-compatible');
      }
      return item;
    });
  }
  return {
    async list() { return read(); },
    async get(id) {
      checkId(id);
      const readings = read();
      const index = indexOf(readings, id);
      return index < 0 ? null : readings[index];
    },
    async save(reading) {
      if (!reading || Array.isArray(reading) || typeof reading !== 'object') throw new TypeError('A reading object is required');
      checkId(reading.id);
      const patch = JSON.parse(serialize(reading));
      checkId(patch.id);
      const readings = read();
      const index = indexOf(readings, patch.id);
      const saved = index < 0 ? patch : { ...readings[index], ...patch, id: readings[index].id };
      if (index < 0) readings.unshift(saved);
      else readings[index] = saved;
      getStorage().setItem(KEY, serialize(readings));
      return saved;
    },
    async remove(id) {
      checkId(id);
      const readings = read();
      const index = indexOf(readings, id);
      if (index < 0) return false;
      readings.splice(index, 1);
      getStorage().setItem(KEY, serialize(readings));
      return true;
    },
  };
}
