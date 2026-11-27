import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent runs this after model subprocesses exit. No product methods are replaced.
await withBrowserFixture(async (browser, { origin, decks }) => {
  let checks = 0;
  const equal = (a, b, label) => { assert.deepEqual(a, b, label); checks++; };
  const ok = (value, label) => { assert.ok(value, label); checks++; };
  const read = expression => browser.evaluate(expression);
  const frames = () => read('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
  const route = async path => {
    await browser.send('Page.navigate', { url: origin + path });
    await browser.wait(`location.pathname === ${JSON.stringify(path)} && !!document.querySelector('#app .panel')`, path);
    await frames();
  };
  const activate = async (selector, key) => {
    await browser.tabTo(selector);
    equal(await read(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`), true, `native focus ${selector}`);
    await browser.press(key);
    await frames();
  };
  // Browser.press deliberately has a small supported vocabulary; dispatch arrows
  // directly through CDP, not synthetic DOM events or programmatic focus.
  const arrow = async key => {
    const codes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
    for (const type of ['keyDown', 'keyUp']) await browser.send('Input.dispatchKeyEvent', {
      type, key, code: key, windowsVirtualKeyCode: codes[key],
    });
    await frames();
  };
  const tile = id => `[data-deck-id="${id}"]`;
  await browser.click('#tile-new');
  await browser.wait('location.pathname === "/new" && !!document.querySelector("#question")');
  equal(await read('document.activeElement.id'), 'question', 'question-first native autofocus');
  equal(await read('document.querySelector("#home-step-deck").classList.contains("step-hidden")'), true, 'decks initially concealed');
  equal(await read('document.querySelector("#start-draw").disabled'), true, 'blank question guards Start');
  await browser.insertText('Residual browser acceptance?');
  await browser.wait('!document.querySelector("#home-step-deck").classList.contains("step-hidden")');
  await browser.tabTo(tile('alpha'));
  const selectedBefore = await read('Array.from(document.querySelectorAll(".deck-tile"), e => e.getAttribute("aria-pressed"))');
  for (const [key, id] of [['ArrowLeft', 'alpha'], ['ArrowUp', 'alpha'], ['ArrowRight', 'beta'], ['ArrowDown', 'beta'], ['ArrowRight', 'beta'], ['ArrowUp', 'alpha'], ['ArrowDown', 'beta'], ['ArrowLeft', 'alpha']]) {
    await arrow(key);
    equal(await read('document.activeElement.dataset.deckId'), id, `${key}: clamped focus`);
    equal(await read('Array.from(document.querySelectorAll(".deck-tile"), e => e.getAttribute("aria-pressed"))'), selectedBefore, 'arrows do not select');
    equal(await read('location.pathname'), '/new', 'arrows never start');
  }
  for (const [id, key] of [['beta', 'Enter'], ['alpha', 'Space']]) {
    await activate(tile(id), key);
    equal(await read(`document.querySelector(${JSON.stringify(tile(id))}).getAttribute('aria-pressed')`), 'true', `${key} selects`);
    equal(await read('location.pathname'), '/new', 'selection never starts reading');
    equal(await read('document.querySelector("#home-step-count").classList.contains("step-hidden")'), false, 'count disclosed after selection');
  }

  // Seed only the owned temporary origin's saved-record boundary; bootstrap,
  // history, detail, and captured native image error handler remain real.
  const interpretation = '😀'.repeat(120) + ' FULL DETAIL TAIL <&> preserved';
  const record = { id: 'ui-residual-owned', deckId: 'alpha', deckLabel: decks[0].label,
    question: 'Owned residual record', createdAt: '2026-11-23T12:00:00Z',
    interpretation, cards: decks[0].cards.slice(0, 5).map(({ id, name, imagePath }) => ({ id, name, imagePath })) };
  await read(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify([record]))})`);
  await browser.send('Network.enable');
  await browser.send('Network.setCacheDisabled', { cacheDisabled: true });
  await browser.send('Network.setBypassServiceWorker', { bypass: true });
  const counts = new Map();
  const countRequests = ({ data }) => {
    const event = JSON.parse(data);
    if (event.method !== 'Network.requestWillBeSent') return;
    const path = new URL(event.params.request.url).pathname;
    if (/^\/decks\/alpha\/(card-\d+\.png|cardback\.jpg)$/.test(path)) counts.set(path, (counts.get(path) || 0) + 1);
  };
  browser.socket.addEventListener('message', countRequests);
  try {
    await route('/history');
    await browser.wait('document.querySelectorAll(".journal-thumb").length === 4');
    for (const image of await read('Array.from(document.querySelectorAll(".journal-thumb"), e => ({alt:e.alt, loading:e.loading}))')) {
      ok(/^Alpha Card [1-4]$/.test(image.alt), 'face card-name alt');
      equal(image.loading, 'lazy', 'lazy thumbnails');
    }
    equal(await read('document.querySelector(".journal-excerpt").textContent'), '😀'.repeat(120), '120 codepoints, not UTF-16 units');
    for (const width of [1440, 320]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      await frames();
      const excerpt = await read(`(() => { const e = document.querySelector('.journal-excerpt'), s = getComputedStyle(e), r = e.getBoundingClientRect();
        return { text:e.textContent, fade:s.maskImage || s.webkitMaskImage, fits:r.width > 0 && r.left >= 0 && r.right <= innerWidth, overflow:document.documentElement.scrollWidth > innerWidth }; })()`);
      equal(excerpt.text, '😀'.repeat(120), `${width}: bounded Unicode excerpt`);
      ok(excerpt.fade.includes('linear-gradient'), `${width}: excerpt fade retained`);
      ok(excerpt.fits && !excerpt.overflow, `${width}: responsive excerpt fits`);
    }
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await frames();
    await browser.click('[data-reading-id="ui-residual-owned"]');
    await browser.wait('!!document.querySelector(".reading-detail-interpretation")');
    equal(await read('document.querySelector(".reading-detail-interpretation").textContent'), interpretation, 'full escaped detail preserved');
    equal(await read('JSON.parse(localStorage.getItem("card_reader_readings"))[0].interpretation'), interpretation, 'saved original intact');

    await browser.send('Network.setBlockedURLs', { urls: ['*://*/decks/alpha/card-*.png'] });
    await route('/history');
    await browser.wait('document.querySelectorAll("img.journal-thumb").length === 4 && Array.from(document.querySelectorAll("img.journal-thumb")).every(e => e.dataset.historyFallback === "true" && e.complete && e.naturalWidth > 0)');
    equal(await read('Array.from(document.querySelectorAll("img.journal-thumb"), e => [new URL(e.src).pathname, e.alt, e.loading])'), Array.from({ length: 4 }, () => ['/decks/alpha/cardback.jpg', '', 'lazy']), 'real failed faces decode cardback with empty alt');

    await browser.send('Network.setBlockedURLs', { urls: ['*://*/decks/alpha/card-*.png', '*://*/decks/alpha/cardback.jpg'] });
    counts.clear();
    await route('/history');
    await browser.wait('document.querySelectorAll("span.journal-thumb[aria-hidden=true]").length === 4 && !document.querySelector("img.journal-thumb")');
    const settled = [...counts.entries()].sort();
    ok(settled.some(([path, count]) => path.endsWith('cardback.jpg') && count > 0), 'terminal fallback actually requested');
    ok(settled.every(([, count]) => count > 0 && count <= 4), 'bounded image requests');
    await read('new Promise(r => setTimeout(r, 750))');
    equal([...counts.entries()].sort(), settled, 'no recursive requests after terminal placeholder');
    equal(await read('document.querySelectorAll("span.journal-thumb[aria-hidden=true]").length'), 4, 'terminal placeholders remain stable');
  } finally {
    browser.socket.removeEventListener('message', countRequests);
    await browser.send('Network.setBlockedURLs', { urls: [] });
  }

  for (const width of [1440, 320]) {
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await route('/settings');
    const state = await read(`(() => {
      const help = Array.from(document.querySelectorAll('h1,h2,h3,h4')).find(e => e.textContent === 'Install & Offline Help');
      const controls = document.querySelector('.settings-controls-card');
      const library = document.querySelector('.settings-deck-library');
      return { first: !!help && !!controls && !!library && !!(help.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(help.compareDocumentPosition(library) & Node.DOCUMENT_POSITION_FOLLOWING),
        above: !!help && help.getBoundingClientRect().top < controls.getBoundingClientRect().top,
        guidance: help?.parentElement.textContent,
        retained: ['#default-deck','#default-count','#save-defaults','#clear-cache'].every(s => !!document.querySelector(s)),
        overflow: document.documentElement.scrollWidth > innerWidth };
    })()`);
    ok(state.first && state.above, `${width}: help before controls/library in DOM and layout`);
    ok(/iOS/.test(state.guidance) && /Android/.test(state.guidance) && /Desktop/.test(state.guidance) && /Offline/.test(state.guidance), 'platform/offline guidance retained');
    ok(state.retained, 'defaults/cache controls retained');
    equal(state.overflow, false, `${width}: no page overflow`);
  }
  console.log(JSON.stringify({ journey: 'ui-residual', checks, imageFailure: 'CDP blocked URLs; cache disabled; service worker bypassed' }));
}, { staticOnly: true });
