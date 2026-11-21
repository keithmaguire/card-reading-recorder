import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';
import { buildReadingPayload, buildArchivePayload } from '../web/app-core.js';

// OPTIONAL: parent runs only after model subprocesses exit. Private fixture only.
// Protocol boundary is intercepted: this is NOT native MUA or Firefox certification.
await withBrowserFixture(async (browser, { origin, decks }) => {
  const readings = decks.map((deck, index) => ({
    id: `email-${index}`, createdAt: `2026-11-2${index + 1}T12:00:00.000Z`,
    question: `Question ${index}: étoiles 🌟? &body=not-a-field`, deckId: deck.id, deckLabel: deck.label,
    cards: [deck.cards[4], deck.cards[1]].map(({ id, name, filename, imagePath }, i) => ({ id, name, filename, imagePath, position: i + 1 })),
    cardCount: 2, interpretation: `First line ${index}\n\nÉtoile 🌟 & + % ? #\nLast line`,
  }));
  let checks = 0;
  const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const observe = (expression) => browser.evaluate(expression);
  await observe(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify(readings))})`);
  const navigate = async (path) => {
    await browser.send('Page.navigate', { url: `${origin}${path}` });
    await browser.wait(`Boolean(document.querySelector(${JSON.stringify(path === '/settings' ? '#share-archive' : '#share-reading')}))`, 'saved fixture route');
    await browser.wait(`document.readyState === 'complete' && Array.from(document.querySelectorAll('.reading-detail-cards img')).every(i => i.complete && i.naturalWidth > 0)`, 'saved view and valid card images loaded');
    await observe('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await observe(`(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
      window.__emailClicks = [];
      document.addEventListener('click', event => {
        const a = event.target.closest('[data-email-link]');
        if (a) { event.preventDefault(); window.__emailClicks.push(a.href); }
      }, true);
    })()`);
  };
  const inspect = async (expectedReadings, expectedText) => {
    await browser.click('[data-preview-mode="email"]');
    await browser.wait('Boolean(document.querySelector(".share-preview-code[aria-label]"))', 'plain-text Email preview');
    const actual = await observe(`(() => {
      const a = document.querySelector('[data-email-link]'), u = new URL(a.href);
      return { protocol:u.protocol, recipient:u.pathname, keys:[...u.searchParams.keys()],
        subject:u.searchParams.get('subject'), body:u.searchParams.get('body'),
        preview:document.querySelector('[aria-label="Full email text"]').textContent,
        details:document.querySelector('.share-card-images summary').textContent };
    })()`);
    equal(actual.protocol, 'mailto:', 'real mailto anchor');
    equal(actual.recipient, '', 'no recipient injection');
    equal(actual.keys, ['subject', 'body'], 'no query injection');
    equal(actual.body, expectedText, 'complete prepared plain body');
    equal(actual.preview, expectedText, 'actual rendered preview equals draft');
    equal(actual.details, 'Card images—copy or save separately', 'honest separate image label');
    await browser.click('.share-card-images summary');
    // Lazy images must be scrolled into view before decoding, including narrow screens.
    const count = expectedReadings.reduce((n, r) => n + r.cards.length, 0);
    for (let i = 0; i < count; i++) {
      await observe(`document.querySelectorAll('.share-card-image img')[${i}].scrollIntoView({block:'center'})`);
      await browser.wait(`(() => { const i = document.querySelectorAll('.share-card-image img')[${i}]; return i.complete && i.naturalWidth > 0; })()`, `native image ${i} decoded`);
    }
    equal(await observe(`Array.from(document.querySelectorAll('.share-card-image img'), i => ({src:new URL(i.src).pathname,alt:i.alt,lazy:i.loading}))`),
      expectedReadings.flatMap((r) => r.cards.map((c) => ({ src: c.imagePath, alt: `${c.position}. ${c.name}`, lazy: 'lazy' }))), 'full-source ordered associations');
    equal(await observe(`Array.from(document.querySelectorAll('.share-card-image a[target="_blank"]'), a => new URL(a.href).pathname)`),
      expectedReadings.flatMap((r) => r.cards.map((c) => c.imagePath)), 'safe individual full-image links');
    await browser.click('[data-email-link]');
    equal(await observe('window.__emailClicks.length'), 1, 'user protocol activation intercepted, not sent');
    equal(await observe('Boolean(document.querySelector("#share-backdrop"))'), true, 'sheet remains after Email');
    equal(await observe('document.querySelector(".share-card-images").open'), true, 'image access retained');
    return actual;
  };
  for (const width of [320, 390]) {
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    await navigate('/reading/email-0');
    await browser.click('#share-reading');
    const single = await inspect([readings[0]], buildReadingPayload(readings[0], { origin }).textContent);
    equal(single.subject, buildReadingPayload(readings[0]).emailSubject, 'single subject equality');
    equal(await observe(`document.querySelector('.share-modal').scrollWidth <= document.querySelector('.share-modal').clientWidth + 1`), true, `${width}px modal fits`);
    await browser.click('[data-share="close"]');
    equal(await observe('!document.querySelector("#share-backdrop")'), true, 'close removes sheet');
    await navigate('/settings');
    await browser.click('#share-archive');
    await browser.click('[data-archive-reading-id="email-0"]');
    // Export timestamp is chosen when the sheet opens; decode it from actual payload.
    const body = await observe('new URL(document.querySelector("[data-email-link]").href).searchParams.get("body")');
    const nowIso = body.match(/^Exported: (.+)$/m)[1];
    const archive = buildArchivePayload(readings, ['email-1'], { nowIso });
    const actual = await inspect([readings[1]], archive.textContent);
    equal(actual.subject, archive.emailSubject, 'archive subject equality');
    equal(await observe('document.querySelector("[data-archive-reading-id=email-0]").checked'), false, 'selection retained after Email');
    await browser.click('[data-archive-select="none"]');
    await browser.wait('!document.querySelector("[data-email-link]").hasAttribute("href")', 'empty archive disables protocol link');
    equal(await observe('document.querySelectorAll(".share-card-image img").length'), 0, 'empty archive clears images');
    await browser.click('[data-share="close"]');
  }
  console.log(JSON.stringify({ checks, status: 'PASS', limits: 'Private real-app Chrome DOM/protocol boundary only; no mail launch/send/download, clipboard write, native context-menu or physical Firefox certification.' }));
});
