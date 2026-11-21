import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { buildArchivePayload, buildReadingPayload, escapeHtml, sanitizeFilename } from './app-core.js';
import { buildSharePreviewMarkup, createShareContent } from './app-share.js';

// Execute the actual entry-point sheet/controller; fake only DOM and platform I/O.
const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, '')
  .replace(/\nbootstrap\(\);\s*$/, '\n');
const reading = (id) => ({ id, createdAt: '2026-11-21T12:00:00Z', question: `Question ${id} 🌟? &body=bad`,
  deckId: 'deck', deckLabel: 'Deck', cards: [{ position: 1, name: `Card ${id}`, imagePath: `/full/${id}.png` }], interpretation: `Answer ${id}` });
const raster = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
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
function sheet(archive = true, fixtures = [reading('one'), reading('two')]) {
  const frame = node(), email = node(), close = node({ 'data-share': 'close' });
  const save = node({ 'data-share': 'save-html' });
  const downloads = [];
  const modes = ['message', 'email', 'save-text', 'save-html'].map((mode) => node({ 'data-preview-mode': mode }));
  const inputs = ['one', 'two'].map((id) => node({ 'data-archive-reading-id': id }));
  const selects = ['all', 'none'].map((mode) => node({ 'data-archive-select': mode }));
  let inserted = '', removed = false;
  const backdrop = { ...node(), remove() { removed = true; },
    querySelector(selector) { return selector === '#share-preview-frame' ? frame : null; },
    querySelectorAll(selector) {
      return ({ '[data-email-link]': [email], '[data-preview-mode]': modes,
        '[data-share]': [close, save], '[data-archive-reading-id]': archive ? inputs : [],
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
    window: {}, buildArchivePayload, buildReadingPayload, escapeHtml, sanitizeFilename,
    // Node has no image decoder: stub only that boundary, not HTML generation.
    createShareContent: (payload, options) => createShareContent(payload, { ...options,
      decodeImage: async data => { assert.equal(data, raster); return true; } }),
    buildSharePreviewMarkup, raster,
    alert() { throw new Error('Unexpected alert'); },
    fixtureReadings: fixtures,
    createReadingDraft: () => ({}), pendingImage,
  });
  runInContext(source, context);
  runInContext(`appState.readings = fixtureReadings; buildCardImageFile = () => pendingImage;`, context);
  context.recordDownload = (...args) => downloads.push(args);
  runInContext(`downloadFile = recordDownload; blobToDataUrl = async () => raster;`, context);
  runInContext(archive ? `openShareSheet({ kind: 'archive' })` : `openShareSheet({ kind: 'reading', reading: fixtureReadings[0] })`, context);
  return { frame, email, close, save, downloads, modes, inputs, selects, finishImage, context,
    removed: () => removed, inserted: () => inserted, shareCalls: () => shareCalls };
}

test('real sheet synchronously exposes mailto without Web Share files or automatic EML download', async () => {
  const ui = sheet(false);
  const mail = new URL(ui.email.href);
  assert.equal(mail.searchParams.get('body'), buildReadingPayload(reading('one')).textContent);
  assert.match(ui.inserted(), /<a[^>]*data-email-link>Send as email<\/a>/);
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

test('HTML actual sheet download equals sandboxed preview; preview mode changes do not cancel export', async () => {
  const ui = sheet(false);
  ui.modes[3].fire('click');
  ui.finishImage({ name: 'full.png' });
  await tick(); await tick();
  const preview = ui.frame.innerHTML;
  await ui.save.fire('click');
  assert.equal(ui.downloads.length, 1);
  const [filename, html, mime] = ui.downloads[0];
  assert.equal(filename, buildReadingPayload(reading('one')).textFilename.replace(/\.txt$/, '.html'));
  assert.equal(mime, 'text/html;charset=utf-8');
  assert.equal(preview, `<iframe class="share-html-preview" title="HTML file preview" sandbox="" srcdoc="${escapeHtml(html)}"></iframe>`);
  assert.ok(html.includes(raster));
  assert.equal(ui.removed(), true);
  const closedMarkup = ui.frame.innerHTML;
  await ui.save.fire('click');
  await ui.modes[1].fire('click'); await tick();
  assert.equal(ui.frame.innerHTML, closedMarkup);
  assert.equal(ui.downloads.length, 1);
  const changedMode = sheet(false);
  const download = changedMode.save.fire('click');
  changedMode.modes[1].fire('click');
  changedMode.finishImage(null);
  await download; await tick();
  assert.equal(changedMode.downloads.length, 1);
});

test('HTML filenames sanitize adversarial long deck/question values and retain the .html suffix', async () => {
  const fixture = { ...reading('one'), deckLabel: '../Évil <deck> '.repeat(40), question: '🌟 / ? <script>'.repeat(50) };
  const ui = sheet(false, [fixture]);
  const saving = ui.save.fire('click');
  ui.finishImage(null); await saving;
  const filename = ui.downloads[0][0];
  assert.equal(filename.length <= 96, true);
  assert.match(filename, /^reading-[a-z0-9._-]+\.html$/);
  assert.doesNotMatch(filename, /[<>/?🌟]/);
  assert.equal(filename, `${sanitizeFilename(buildReadingPayload(fixture).textFilename.replace(/\.txt$/, '')).slice(0, 91)}.html`);
});

test('HTML close and changed archive selection invalidate pending downloads and preview publication', async () => {
  for (const cancel of ['close', 'selection', 'none', 'roundtrip']) {
    const ui = sheet();
    ui.modes[3].fire('click');
    const pending = ui.save.fire('click');
    if (cancel === 'close') ui.close.fire('click');
    else if (cancel === 'none') ui.selects[1].fire('click');
    else {
      ui.inputs[0].checked = false; ui.inputs[0].fire('change');
      if (cancel === 'roundtrip') { ui.inputs[0].checked = true; ui.inputs[0].fire('change'); }
    }
    const before = ui.frame.innerHTML;
    ui.finishImage(null);
    await pending; await tick();
    assert.equal(ui.downloads.length, 0, cancel);
    if (cancel === 'close' || cancel === 'none') assert.equal(ui.frame.innerHTML, before);
    if (cancel === 'selection') { assert.doesNotMatch(ui.frame.innerHTML, /Question one/); assert.match(ui.frame.innerHTML, /Question two/); }
    if (cancel === 'none') {
      let alerts = 0; ui.context.alert = () => { alerts++; };
      await ui.save.fire('click');
      assert.equal(alerts, 1); assert.equal(ui.downloads.length, 0);
    }
  }
});

test('real Message sender preserves text-only fallback and cancellation without error', async () => {
  const ui = sheet();
  await runInContext(`sendAsMessage(createShareContent(buildArchivePayload(fixtureReadings, ['two'])))`, ui.context);
  assert.equal(ui.shareCalls(), 1);
  assert.equal(ui.removed(), false);
});
