import { validEditTimestamps } from './saved-interpretation.js';
// Legacy 1.0 snapshots only. Never pass untrusted records through the lossy
// storage normalizer: validate first and copy the exact supported fields.
const recordKeys = ['id', 'createdAt', 'question', 'deckId', 'deckLabel', 'cardCount', 'cards', 'interpretation'];
const cardKeys = ['id', 'name', 'filename', 'imagePath', 'position'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string';
const nonempty = value => text(value) && value.trim().length > 0;
function keys(value, required, optional = []) {
  return object(value) && required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}
function safeImage(value) {
  if (!text(value) || /[\u0000-\u0020\u007f\\]/.test(value)) return false;
  if (!value) return true;
  try { return ['http:', 'https:'].includes(new URL(value, 'https://snapshot.invalid/').protocol); }
  catch { return false; }
}
function routableId(value) {
  if (!nonempty(value) || value === '.' || value === '..' || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { return decodeURIComponent(encodeURIComponent(value)) === value; }
  catch { return false; }
}
function copyReading(value) {
  return Object.fromEntries([...recordKeys, ...(Object.hasOwn(value, 'editTimestamps') ? ['editTimestamps'] : [])].map(key => [key, key === 'cards'
    ? value.cards.map(card => Object.fromEntries(cardKeys.map(field => [field, card[field]]))) : value[key]]));
}
export function parseReadingImport(source) {
  let envelope;
  try { envelope = JSON.parse(source); } catch { throw new Error('Invalid JSON file.'); }
  const single = keys(envelope, ['version', 'reading'], ['cardImages']);
  const archive = keys(envelope, ['version', 'readings'], ['exportedAt', 'totalReadings']);
  if ((!single && !archive) || envelope.version !== '1.0') throw new Error('Expected a legacy version 1.0 reading or archive.');
  const readings = single ? [envelope.reading] : envelope.readings;
  if (!Array.isArray(readings) || !readings.length) throw new Error('Archive must contain readings.');
  if (archive && ((Object.hasOwn(envelope, 'totalReadings') && envelope.totalReadings !== readings.length)
    || (Object.hasOwn(envelope, 'exportedAt') && (!nonempty(envelope.exportedAt) || Number.isNaN(Date.parse(envelope.exportedAt)))))) throw new Error('Invalid archive metadata.');
  if (single && Object.hasOwn(envelope, 'cardImages') && (!Array.isArray(envelope.cardImages)
    || envelope.cardImages.length !== envelope.reading?.cards?.length
    || envelope.cardImages.some(item => !keys(item, ['position', 'name', 'imageUrl']) || !Number.isInteger(item.position)
      || !text(item.name) || !safeImage(item.imageUrl)))) throw new Error('Invalid cardImages metadata.');
  const errors = [];
  readings.forEach((reading, index) => {
    if (!keys(reading, recordKeys, ['editTimestamps']) || (Object.hasOwn(reading, 'editTimestamps') && !validEditTimestamps(reading.editTimestamps)) || !routableId(reading.id) || !['deckId', 'createdAt'].every(key => nonempty(reading[key]))
      || Number.isNaN(Date.parse(reading.createdAt)) || !['question', 'deckLabel', 'interpretation'].every(key => text(reading[key]))
      || !Number.isInteger(reading.cardCount) || reading.cardCount < 1 || reading.cardCount > 7
      || !Array.isArray(reading.cards) || reading.cards.length !== reading.cardCount
      || reading.cards.some(card => !keys(card, cardKeys) || !nonempty(card.id) || !nonempty(card.name)
        || !text(card.filename) || !safeImage(card.imagePath) || !Number.isInteger(card.position) || card.position < 1)
      || new Set(reading.cards.map(card => card.id)).size !== reading.cards.length
      || new Set(reading.cards.map(card => card.position)).size !== reading.cards.length) errors.push(`Reading ${index + 1}: invalid snapshot.`);
  });
  if (errors.length) throw new Error(errors.join('\n'));
  return readings.map(copyReading);
}
const fingerprint = reading => JSON.stringify(copyReading(reading));
export function planReadingImport(existing, incoming) {
  const groups = new Map();
  for (const reading of incoming) {
    if (!groups.has(reading.id)) groups.set(reading.id, []);
    groups.get(reading.id).push(reading);
  }
  const added = [], identical = [], conflicts = [];
  for (const [id, group] of groups) {
    const stored = existing.filter(reading => reading.id === id);
    const signatures = new Set([...stored, ...group].map(fingerprint));
    if (signatures.size > 1) conflicts.push(...group);
    else if (stored.length) identical.push(...group);
    else { added.push(group[0]); identical.push(...group.slice(1)); }
  }
  return { added, identical, conflicts, readings: [...existing, ...added].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
}

// Async lifecycle is explicit; no draft API is available to this controller.
export function createReadingImportController({ getReadings, saveReadings, setReadings, show, active }) {
  let generation = 0, pending = null;
  function cancel() { generation++; pending = null; }
  return {
    cancel,
    async select(file) {
      cancel();
      const token = generation;
      show({ message: 'Reading file…' });
      try {
        const source = await file.text();
        if (token !== generation || !active()) return;
        pending = parseReadingImport(source);
        show({ plan: planReadingImport(getReadings(), pending), pending });
      } catch (error) {
        if (token === generation && active()) { pending = null; show({ message: error.message }); }
      }
    },
    confirm() {
      if (!pending || !active()) return;
      const plan = planReadingImport(getReadings(), pending);
      const result = saveReadings(plan.readings);
      if (!result.ok) { show({ message: 'Import could not be saved. Allow site storage or free space, reload if history was unreadable, and select the file again.' }); cancel(); return; }
      setReadings(plan.readings);
      cancel();
      show({ message: `Import complete: ${plan.added.length} added, ${plan.identical.length} identical, ${plan.conflicts.length} conflicting (not imported).` });
    },
  };
}
