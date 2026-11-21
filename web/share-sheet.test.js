import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { buildArchivePayload, buildReadingPayload, escapeHtml } from './app-core.js';
import { buildSharePreviewMarkup, createShareContent } from './app-share.js';

// Execute the actual entry-point sheet/controller; fake only DOM and platform I/O.
const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, '')
  .replace(/\nbootstrap\(\);\s*$/, '\n');
const reading = (id) => ({ id, createdAt: '2026-11-21T12:00:00Z', question: `Question ${id} 🌟? &body=bad`,
  deckId: 'deck', deckLabel: 'Deck', cards: [{ position: 1, name: `Card ${id}`, imagePath: `/full/${id}.png` }], interpretation: `Answer ${id}` });
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function node(attrs = {}) {
  const listeners = {};
  return { attrs, listeners, checked: true, innerHTML: '', classList: { toggle() {} },
    getAttribute(key) { return this.attrs[key] ?? null; },
    setAttribute(key, value) { this.attrs[key] = value; },
    removeAttribute(key) { delete this.attrs[key]; if (key === 'href') delete this.href; },
    addEventListener(type, callback) { listeners[type] = callback; },
    fire(type) { return listeners[type]?.({ target: this }); },
  };
}
function sheet(archive = true) {
  const frame = node(), email = node(), close = node({ 'data-share': 'close' });
  const modes = ['message', 'email', 'save-text', 'save-json'].map((mode) => node({ 'data-preview-mode': mode }));
  const inputs = ['one', 'two'].map((id) => node({ 'data-archive-reading-id': id }));
  const selects = ['all', 'none'].map((mode) => node({ 'data-archive-select': mode }));
  let inserted = '', removed = false;
  const backdrop = { ...node(), remove() { removed = true; },
    querySelector(selector) { return selector === '#share-preview-frame' ? frame : null; },
    querySelectorAll(selector) {
      return ({ '[data-email-link]': [email], '[data-preview-mode]': modes,
        '[data-share]': [close], '[data-archive-reading-id]': archive ? inputs : [],
        '[data-archive-reading-id]:checked': archive ? inputs.filter((input) => input.checked) : [],
        '[data-archive-select]': archive ? selects : [] })[selector] || [];
    },
  };
  let finishImage;
  const pendingImage = new Promise((resolve) => { finishImage = resolve; });
  let shareCalls = 0;
  const context = createContext({
    navigator: { share: async () => { shareCalls++; throw Object.assign(new Error('cancel'), { name: 'AbortError' }); } },
    document: { getElementById: (id) => id === 'share-backdrop' ? backdrop : null,
      body: { insertAdjacentHTML(_where, html) { inserted = html; } } },
    window: {}, buildArchivePayload, buildReadingPayload, escapeHtml, createShareContent, buildSharePreviewMarkup,
    alert() { throw new Error('Unexpected alert'); },
    fixtureReadings: [reading('one'), reading('two')],
    createReadingDraft: () => ({}), pendingImage,
  });
  runInContext(source, context);
  runInContext(`appState.readings = fixtureReadings; buildCardImageFile = () => pendingImage;`, context);
  runInContext(archive ? `openShareSheet({ kind: 'archive' })` : `openShareSheet({ kind: 'reading', reading: fixtureReadings[0] })`, context);
  return { frame, email, close, modes, inputs, selects, finishImage, context,
    removed: () => removed, inserted: () => inserted, shareCalls: () => shareCalls };
}

test('real sheet synchronously exposes mailto without Web Share files or automatic EML download', async () => {
  const ui = sheet(false);
  const mail = new URL(ui.email.href);
  assert.equal(mail.searchParams.get('body'), buildReadingPayload(reading('one')).textContent);
  assert.match(ui.inserted(), /<a[^>]*data-email-link>Email text only<\/a>/);
  assert.doesNotMatch(ui.inserted(), /data-share="email"/);
  assert.equal(ui.shareCalls(), 0);
  await ui.modes[1].fire('click');
  await tick();
  assert.match(ui.frame.innerHTML, /Card images—copy or save separately/);
  assert.equal(ui.removed(), false);
  const before = ui.frame.innerHTML;
  ui.finishImage(null); // earlier Message preview must not overwrite Email
  await tick();
  assert.equal(ui.frame.innerHTML, before);
  assert.doesNotMatch(source, /sendAsEmail|emailFile|downloadBlob|message\/rfc822|fetchImageDataUrl/);
});

test('real archive selection clears href/images and stale pending previews cannot publish after close', async () => {
  const ui = sheet();
  await ui.modes[1].fire('click'); await tick();
  assert.match(ui.frame.innerHTML, /Card one/);
  assert.match(ui.frame.innerHTML, /Card two/);
  ui.inputs[0].checked = false;
  ui.inputs[0].fire('change');
  assert.doesNotMatch(new URL(ui.email.href).searchParams.get('body'), /Question one/);
  await tick();
  assert.doesNotMatch(ui.frame.innerHTML, /Card one/);
  assert.match(ui.frame.innerHTML, /Card two/);
  ui.selects[1].fire('click'); await tick();
  assert.equal(ui.email.href, undefined);
  assert.equal(ui.email.attrs['aria-disabled'], 'true');
  assert.match(ui.frame.innerHTML, /Select at least one/);
  ui.selects[0].fire('click');
  ui.modes[0].fire('click');
  ui.close.fire('click');
  const before = ui.frame.innerHTML;
  ui.finishImage(null); await tick();
  assert.equal(ui.removed(), true);
  assert.equal(ui.frame.innerHTML, before);
});

test('real Message sender preserves text-only fallback and cancellation without error', async () => {
  const ui = sheet();
  await runInContext(`sendAsMessage(createShareContent(buildArchivePayload(fixtureReadings, ['two'])))`, ui.context);
  assert.equal(ui.shareCalls(), 1);
  assert.equal(ui.removed(), false);
});
