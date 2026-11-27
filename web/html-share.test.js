import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { buildArchivePayload, buildReadingPayload, escapeHtml } from './app-core.js';
import { createShareContent, buildSharePreviewMarkup, decodeHtmlImage } from './app-share.js';

// Real 1x1 PNG; Node injects the decoder boundary, browser journey decodes real bytes.
const raster = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';
const reading = (id) => ({ id, createdAt: '2026-11-21T12:00:00Z', deckId: 'deck', deckLabel: '<Deck>', question: `${id} <script>alert(1)</script> 🌟`, interpretation: '完整\n<&"\'>'.repeat(10000), cards: [1, 2, 3].map(position => ({ position, name: `${id}-${position} <img>`, imagePath: `/${id}/${position}.png` })) });

test('valid raster fixture has PNG signature, checked chunks and a real RGBA pixel', () => {
  const bytes = Buffer.from(raster.split(',')[1], 'base64');
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const chunks = [];
  for (let offset = 8; offset < bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const body = bytes.subarray(offset + 4, offset + 8 + length);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    assert.equal((crc ^ 0xffffffff) >>> 0, bytes.readUInt32BE(offset + 8 + length));
    chunks.push([body.subarray(0, 4).toString(), body.subarray(4)]);
    offset += length + 12;
  }
  assert.deepEqual(chunks.map(([type]) => type), ['IHDR', 'IDAT', 'IEND']);
  assert.equal(chunks[0][1].toString('hex'), '00000001000000010806000000');
  assert.deepEqual(inflateSync(chunks[1][1]), Buffer.from([0, 255, 0, 0, 255]));
});

test('HTML is independently memoized, ordered, complete, escaped and independent of Web Share', async () => {
  const payload = buildArchivePayload([reading('one'), reading('excluded'), reading('two')], ['two', 'one'], { nowIso: '2026-11-21T12:00:00Z' });
  const loaded = [];
  const content = createShareContent(payload, {
    loadCardImageFile: async card => { loaded.push(card.name); return { name: card.name }; },
    loadFileDataUrl: async () => raster,
    decodeImage: async data => { assert.equal(data, raster); return true; },
    canShareFiles: () => { throw new Error('HTML must not check Web Share'); },
  });
  content.getEmail();
  await buildSharePreviewMarkup('email', content);
  assert.deepEqual(loaded, []);
  const pending = content.getHtml();
  assert.equal(pending, content.getHtml());
  const html = await pending;
  assert.doesNotMatch(html, /<pre/);
  for (const entry of payload.readings) {
    assert.ok(html.includes(`<h1>${escapeHtml(entry.question)}</h1>`));
    assert.ok(html.includes(`<div class="reading-body">${escapeHtml(entry.interpretation)}</div>`));
  }
  assert.ok(html.includes('<span class="export-date">2026-11-21T12:00:00Z</span>'));
  assert.equal((html.match(/<img /g) || []).length, 6);
  assert.deepEqual(loaded, ['one-1 <img>', 'one-2 <img>', 'one-3 <img>', 'two-1 <img>', 'two-2 <img>', 'two-3 <img>']);
  assert.ok(html.indexOf('one-3 &lt;img&gt;') < html.indexOf('two-1 &lt;img&gt;'));
  assert.doesNotMatch(html, /excluded|<script|<img>|src="(?:https?:|\/)|<link|<script/i);
  assert.match(html, /default-src 'none'; img-src data:/);
  const preview = await buildSharePreviewMarkup('save-html', content);
  assert.equal(preview, `<p class="muted share-preview-note">HTML preview is visual only. Choose Text preview for readable, selectable content. The downloaded HTML remains interactive and scrollable.</p><iframe class="share-html-preview" title="HTML file preview" inert tabindex="-1" aria-hidden="true" sandbox="" srcdoc="${escapeHtml(html)}"></iframe>`);
  assert.doesNotMatch(preview, /allow-scripts|allow-same-origin|<script/i);
  assert.equal(loaded.length, 6);
});

test('single and archive HTML label creation and every edit date distinctly', async () => {
  const entries = ['one', 'two'].map((id, index) => ({
    ...reading(id), cards: [], createdAt: `2025-01-0${index + 1}T00:00:00.000Z`,
    editTimestamps: [`2026-02-0${index + 1}T00:00:00.000Z`, `2026-03-0${index + 1}T00:00:00.000Z`],
  }));
  for (const payload of [buildReadingPayload(entries[0]), buildArchivePayload(entries, ['one', 'two'])]) {
    const html = await createShareContent(payload).getHtml();
    const articles = html.match(/<article class="reading">[\s\S]*?<\/article>/g);
    const expected = payload.readings || [payload.reading];
    assert.equal(articles.length, expected.length);
    for (const [index, entry] of expected.entries()) {
      assert.deepEqual(articles[index].match(/<span class="reading-date">[^<]*<\/span>/g),
        [`<span class="reading-date">Created: ${entry.createdAt}</span>`]);
      assert.deepEqual(articles[index].match(/<p class="metadata">Edited: [^<]*<\/p>/g),
        entry.editTimestamps.map(date => `<p class="metadata">Edited: ${date}</p>`));
      assert.equal((articles[index].match(/Created:/g) || []).length, 1);
      assert.equal((articles[index].match(/Edited:/g) || []).length, 2);
    }
  }
});

test('missing, rejected and unsafe images retain their card association and visible notices', async () => {
  for (const data of ['data:image/svg+xml;base64,AA==', 'https://remote/image.png', 'data:image/png;base64,AA==" onerror="evil', '']) {
    let decodeCalls = 0;
    const content = createShareContent(buildReadingPayload(reading('one')), {
      decodeImage: () => { decodeCalls++; return true; },
      loadCardImageFile: async card => { if (card.position === 2) throw new Error('missing'); return card.position === 3 ? null : {}; },
      loadFileDataUrl: async () => data,
    });
    const html = await content.getHtml();
    assert.equal(decodeCalls, 0, 'MIME gate must reject before decoding');
    assert.equal((html.match(/Image unavailable — not included in this file/g) || []).length, 3);
    assert.doesNotMatch(html, /<img /);
    for (const position of [1, 2, 3]) assert.match(html, new RegExp(`${position}\\. one-${position} &lt;img&gt;`));
    assert.ok(html.includes(`<div class="reading-body">${escapeHtml(content.payload.reading.interpretation)}</div>`));
  }
});

test('HTML decode rejection, exceptions and unknown results fail closed without affecting Email/Message', async () => {
  for (const result of [false, undefined, 'true', new Error('decode failed')]) {
    let decoded = 0;
    const payload = buildReadingPayload(reading('bad'));
    const content = createShareContent(payload, {
      loadCardImageFile: async () => ({}),
      loadFileDataUrl: async () => 'data:image/png;base64,AA==',
      decodeImage: async () => { decoded++; if (result instanceof Error) throw result; return result; },
    });
    assert.equal(content.getEmail().text, payload.textContent);
    await content.getMessage();
    assert.equal(decoded, 0);
    const html = await content.getHtml();
    assert.equal(decoded, 3);
    assert.equal((html.match(/class="missing"/g) || []).length, 3);
    assert.doesNotMatch(html, /<img /);
  }
});

test('browser decoder requires successful decode and nonzero dimensions and releases src on all outcomes', async () => {
  const original = globalThis.Image;
  try {
    for (const outcome of ['valid', 'reject', 'zero', 'zero-height', 'throw']) {
      const calls = [];
      globalThis.Image = class {
        constructor() { if (outcome === 'throw') throw new Error('no decoder'); }
        set src(value) { calls.push(value); }
        async decode() { calls.push('decode'); if (outcome === 'reject') throw new Error('corrupt'); }
        get naturalWidth() { return outcome === 'zero' ? 0 : 1; }
        get naturalHeight() { return outcome === 'zero-height' ? 0 : 1; }
        removeAttribute(name) { calls.push(`remove:${name}`); }
      };
      assert.equal(await decodeHtmlImage(raster), outcome === 'valid');
      assert.deepEqual(calls, outcome === 'throw' ? [] : [raster, 'decode', 'remove:src']);
    }
    delete globalThis.Image;
    assert.equal(await decodeHtmlImage(raster), false);
  } finally {
    if (original === undefined) delete globalThis.Image;
    else globalThis.Image = original;
  }
});

test('HTML-only serialization preserves raw CR, CRLF, LF and significant Unicode at both parse levels', async () => {
  const raw = 'CR\rCRLF\r\nLF\n<&"\'🌟';
  const payload = { shareTitle: raw, textContent: raw, jsonContent: JSON.stringify({ exportedAt: raw }), reading: { question: raw, interpretation: raw, createdAt: raw, deckLabel: raw, cardCount: raw, cards: [{ position: raw, name: raw }] } };
  const content = createShareContent(payload);
  const html = await content.getHtml();
  const escaped = escapeHtml(raw).replace(/\r/g, '&#13;');
  assert.ok(html.includes(`<div class="reading-body">${escaped}</div>`));
  for (const tag of ['title', 'h1']) assert.ok(html.includes(`<${tag}>${escaped}</${tag}>`));
  assert.ok(html.includes(`<figcaption>${escaped}. ${escaped}</figcaption>`));
  assert.ok(html.includes(`<span class="card-count">${escaped} cards</span>`));
  assert.ok(html.includes(`<span class="export-date">${escaped}</span>`));
  assert.ok(html.includes(`<span class="reading-date">Created: ${escaped}</span>`));
  assert.ok(html.includes(`<span class="reading-deck">${escaped}</span>`));
  assert.equal(content.getEmail().text, raw);
  assert.equal((await content.getMessage()).text, raw);
  const preview = await buildSharePreviewMarkup('save-html', content);
  assert.ok(preview.includes(escapeHtml(html)));
  // Also guard the outer parse layer if a document contains literal CR itself.
  const outer = await buildSharePreviewMarkup('save-html', { getHtml: async () => raw });
  assert.ok(outer.includes(`srcdoc="${escaped}"`));
});

test('one through seven cards use one ordered row before verbatim interpretation, never a flat dump', async () => {
  for (let count = 1; count <= 7; count++) {
    const source = reading(`count-${count}`);
    source.cards = Array.from({ length: count }, (_, i) => ({ position: i + 1, name: 'Long card name '.repeat(20) + i }));
    source.cardCount = count;
    source.interpretation = `  1. ${source.cards[0].name}\r\n2. A numbered card is part of my reading\n\n完整 🌟  `;
    const html = await createShareContent(buildReadingPayload(source)).getHtml();
    assert.equal((html.match(/<figure>/g) || []).length, count);
    assert.equal((html.match(/class="cards"/g) || []).length, 1);
    assert.ok(html.indexOf('<h1>') < html.indexOf('<figure>'));
    assert.ok(html.lastIndexOf('</figure>') < html.indexOf('class="reading-body"'));
    let lastCaption = -1;
    for (const card of source.cards) {
      const offset = html.indexOf(`<figcaption>${card.position}. ${escapeHtml(card.name)}</figcaption>`);
      assert.ok(offset > lastCaption, 'full card captions retain order');
      lastCaption = offset;
    }
    assert.ok(html.includes(`<div class="reading-body">${escapeHtml(source.interpretation).replace(/\r/g, '&#13;')}</div>`));
    assert.ok(html.includes(`<span class="card-count">${count} cards</span>`));
    assert.doesNotMatch(html, /<pre|text-overflow|object-fit:cover/);
    assert.match(html, /flex-wrap:nowrap/);
    assert.match(html, /overflow-x:auto/);
    assert.match(html, /object-fit:contain/);
  }
});

test('empty interpretation gets a clean message, whitespace-only interpretation is preserved', async () => {
  for (const interpretation of ['', '  \r\n  ']) {
    const html = await createShareContent(buildReadingPayload({ ...reading('empty'), interpretation })).getHtml();
    if (interpretation) assert.ok(html.includes(`<div class="reading-body">${interpretation.replace(/\r/g, '&#13;')}</div>`));
    else assert.match(html, /<p class="empty-reading">No reading text available\.<\/p>/);
  }
});

test('email anchor shares all base button selectors instead of approximate styling', () => {
  const css = readFileSync(new URL('./design/styles.css', import.meta.url), 'utf8');
  for (const selector of ['button,\n.share-email-link', 'button:hover,\n.share-email-link:hover', 'button:focus-visible,\n.share-email-link:focus-visible', 'button:disabled,\n.share-email-link[aria-disabled="true"]']) assert.ok(css.includes(selector));
  const layout = css.match(/\n\}\n\n\.share-email-link \{([^}]+)\}/)[1];
  assert.doesNotMatch(layout, /font|border|padding|radius|color|shadow|background/);
});
