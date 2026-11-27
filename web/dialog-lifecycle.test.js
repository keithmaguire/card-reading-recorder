import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { activateDialog, captureDialogReturnFocus } from './dialog-lifecycle.js';

function fixture() {
  const listeners = new Map();
  const doc = { activeElement: null, querySelectorAll: () => [opener], getElementById: () => null,
    addEventListener(k, fn) { listeners.set(k, fn); }, removeEventListener(k) { listeners.delete(k); } };
  function node(id) { return { id, ownerDocument: doc, isConnected: true, tabIndex: 0,
    addEventListener() {}, setAttribute() {}, closest: () => null, getClientRects: () => [1],
    focus() { doc.activeElement = this; }, contains(el) { return el === this; } }; }
  const opener = node('opener'), first = node('card-viewer-flip'), last = node('card-viewer-identity');
  const root = node('card-viewer-backdrop');
  root.querySelectorAll = () => [first, last];
  root.contains = el => [root, first, last].includes(el);
  const figure = node('card-viewer-figure');
  doc.getElementById = id => [root, first, last, figure].find(el => el.id === id);
  opener.focus();
  function key(key, shiftKey = false) {
    const event = { key, shiftKey, target: doc.activeElement, prevented: false,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} };
    listeners.get('keydown')?.(event); return event;
  }
  return { doc, root, first, last, opener, key, listeners };
}
test('actual viewer binding traps focus, preserves identity arrows and disposes on Escape', () => {
  const f = fixture();
  const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const binding = source.slice(source.indexOf('function bindCardViewerOverlay('), source.indexOf('\nfunction handleGlobalKeydown'));
  const context = { document: f.doc, activateDialog, restoreViewerFocus: captureDialogReturnFocus(f.doc), disposeViewerDialog: null };
  runInNewContext(binding, context);
  let closed = 0;
  context.bindCardViewerOverlay({ onClose() { closed++; context.disposeViewerDialog(); }, onShift() {}, onFlip() {} });
  assert.equal(f.doc.activeElement, f.first);
  assert.equal(f.key('Tab', true).prevented, true);
  assert.equal(f.doc.activeElement, f.last);
  assert.equal(f.key('ArrowDown').prevented, false);
  assert.equal(f.key('Tab').prevented, true);
  assert.equal(f.doc.activeElement, f.first);
  f.key('Escape');
  assert.equal(closed, 1);
  assert.equal(f.doc.activeElement, f.opener);
  assert.equal(f.listeners.size, 0);
  f.key('Escape'); assert.equal(closed, 1);
});
test('empty/disabled dialog traps both directions; teardown can suppress restoration', () => {
  const f = fixture(); f.first.disabled = f.last.disabled = true;
  const dispose = activateDialog(f.root, { onClose() {} });
  assert.equal(f.doc.activeElement, f.root);
  f.key('Tab', true); assert.equal(f.doc.activeElement, f.root);
  dispose({ restore: false }); assert.equal(f.listeners.size, 0);
  assert.equal(f.doc.activeElement, f.root);
});
