// Textareas expose LF, while persistence retains each source break's spelling.
export const textareaText = text => text.replace(/\r\n?/g, '\n');

// A native input replaces a contiguous UTF-16 range. Preserve the unchanged
// prefix/suffix by mapping canonical offsets back to source offsets. No diff
// matrix or search: O(source.length + value.length) time and temporary space.
export function reconcileTextarea(source, value) {
  value = textareaText(value);
  const normalized = textareaText(source);
  if (value === normalized) return source;
  let start = 0, end = normalized.length, nextEnd = value.length;
  while (start < end && start < nextEnd && normalized[start] === value[start]) start++;
  while (end > start && nextEnd > start && normalized[end - 1] === value[nextEnd - 1]) { end--; nextEnd--; }
  let offset = 0, sourceStart = 0, sourceEnd = source.length;
  for (let i = 0; i <= source.length; i++) {
    if (offset === start) sourceStart = i;
    if (offset === end) { sourceEnd = i; break; }
    if (source[i] === '\r' && source[i + 1] === '\n') i++;
    offset++;
  }
  return source.slice(0, sourceStart) + value.slice(start, nextEnd) + source.slice(sourceEnd);
}

// Use the native operation, not a textual diff, to distinguish identical breaks.
// Offsets are UTF-16 (like textarea selections), including surrogate pairs.
function applyOperation(source, value, operation) {
  const old = textareaText(source);
  let { selectionStart: start, selectionEnd: end, inputType: type } = operation;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > old.length) return null;
  if (typeof type !== 'string' || type.startsWith('history')) return null;
  if (start === end && type.startsWith('delete')) {
    const width = old.length - value.length;
    if (width < 0) return null;
    if (type.endsWith('Backward')) start -= width;
    else if (type.endsWith('Forward')) end += width;
    else return null;
  } else if (!type.startsWith('insert') && !type.startsWith('delete')) return null;
  const insertedEnd = value.length - (old.length - end);
  if (start < 0 || end > old.length || insertedEnd < start ||
      old.slice(0, start) !== value.slice(0, start) || old.slice(end) !== value.slice(insertedEnd)) return null;
  let offset = 0, sourceStart, sourceEnd;
  for (let i = 0; i <= source.length; i++) {
    if (offset === start) sourceStart = i;
    if (offset === end) { sourceEnd = i; break; }
    if (source[i] === '\r' && source[i + 1] === '\n') i++;
    offset++;
  }
  return source.slice(0, sourceStart) + value.slice(start, insertedEnd) + source.slice(sourceEnd);
}

// Cached undo/redo provenance is bounded by count and UTF-16 storage size.
// Original and current values are retained independently of this cache.
export function createInterpretationEditor(original) {
  let text = original, pending = null, bytes = 0;
  const canonicalOriginal = textareaText(original);
  const history = new Map();
  function remember(canonical, source) {
    if (history.has(canonical)) bytes -= 2 * (canonical.length + history.get(canonical).length);
    history.delete(canonical);
    const size = 2 * (canonical.length + source.length);
    if (size <= 1024 * 1024) { history.set(canonical, source); bytes += size; }
    while (history.size > 32 || bytes > 1024 * 1024) {
      const key = history.keys().next().value;
      bytes -= 2 * (key.length + history.get(key).length);
      history.delete(key);
    }
  }
  return {
    beforeInput(operation) { pending = { ...operation }; },
    get historyUsage() { return { count: history.size, bytes }; },
    input(value) {
      const canonical = textareaText(value);
      const operation = pending;
      pending = null;
      remember(textareaText(text), text);
      const applied = operation ? applyOperation(text, canonical, operation) : null;
      text = canonical === canonicalOriginal ? original
        : applied ?? history.get(canonical) ?? reconcileTextarea(text, canonical);
      remember(canonical, text);
      return text;
    },
  };
}

export function validEditTimestamps(value) {
  return Array.isArray(value) && value.every(item => {
    if (typeof item !== 'string') return false;
    const date = new Date(item);
    return !Number.isNaN(date.valueOf()) && date.toISOString() === item;
  });
}

// Prepare first, publish only after durable storage succeeds.
export async function saveInterpretation(readings, id, text, persist, now = () => new Date().toISOString()) {
  const original = readings.find(reading => reading.id === id);
  if (!original) return { ok: false };
  if (text === original.interpretation) return { ok: true, readings, changed: false };
  const timestamp = now();
  if (!validEditTimestamps([timestamp])) throw new Error('Invalid edit timestamp');
  const replacement = { ...original, interpretation: text, editTimestamps: [...(original.editTimestamps || []), timestamp] };
  const next = readings.map(reading => reading === original ? replacement : reading);
  await persist({ id, interpretation: text, editTimestamps: replacement.editTimestamps });
  return { ok: true, readings: next, changed: true };
}
