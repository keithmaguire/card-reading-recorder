import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { waitFor, withBrowserFixture } from './browser-fixture.mjs';

// Observe the real installation list, never add to or repair a browser cache.
const worker = await readFile(new URL('../web/sw.js', import.meta.url), 'utf8');
const shell = [...worker.match(/const SHELL_FILES = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
// Actual app.js entry and its static imports (including shared transitive imports).
const modules = ['/app.js', '/app-core.js', '/reading-validation.js', '/app-share.js',
  '/chosen-cards-ui.js', '/reading-draft.js', '/deck-cache.js', '/app-ui.js'];

// A timeout, HTTP error, reset, or any error other than refusal is NOT proof of shutdown.
async function confirmConnectionRefused(origin) {
  const url = new URL(origin);
  await new Promise((resolve, reject) => {
    const socket = connect({ host: url.hostname, port: Number(url.port) });
    const finish = (error) => {
      socket.destroy();
      error ? reject(error) : resolve();
    };
    socket.setTimeout(2000, () => finish(new Error('Server shutdown probe timed out')));
    socket.once('connect', () => finish(new Error('Owned fixture server still accepts connections')));
    socket.once('error', (error) => finish(error.code === 'ECONNREFUSED' ? undefined : error));
  });
}

await withBrowserFixture(async (browser, { origin, decks, stopServer }) => {
  let checks = 0;
  const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const observe = (expression) => browser.evaluate(expression);
  const click = (selector) => browser.click(selector);
  const fill = (selector, text) => browser.fill(selector, text);
  const choose = (id) => click(`[data-choose-card-id="${id}"]`);
  const selection = async (ids) => equal(await observe(`Array.from(document.querySelectorAll('.chosen-selection-item'), e => ({id:e.dataset.cardId,label:e.querySelector('.chosen-selection-name').textContent}))`),
    ids.map((id, index) => ({ id, label: `Position ${index + 1}: Alpha Card ${id}` })), 'Offline exact IDs and consecutive positions');

  await browser.wait('Boolean(navigator.serviceWorker.controller)', 'real service-worker control after installation');
  equal(await observe('new URL(navigator.serviceWorker.controller.scriptURL).pathname'), '/sw.js', 'Actual worker controls page');
  const assets = [...shell, '/decks/catalog.json', ...decks.flatMap((deck) => [
    `/decks/${deck.id}/${deck.id}.json`, `/decks/${deck.id}/cardback.jpg`, ...deck.cards.map((card) => card.imagePath),
  ])];
  await browser.wait(`(async () => {
    const paths = ${JSON.stringify(assets)};
    return (await Promise.all(paths.map(async path => (await caches.match(path))?.ok === true))).every(Boolean);
  })()`, 'genuine shell, discovery and both complete eight-card fixture deck caches');
  equal(await observe(`(async () => (await (await caches.match('/decks/catalog.json')).json()).map(deck => deck.id).sort())()`),
    decks.map((deck) => deck.id).sort(), 'Cached discovery is exactly both private decks');
  for (const deck of decks) {
    equal(await observe(`(async () => (await (await caches.match('/decks/${deck.id}/${deck.id}.json')).json()).cards.map(card => ({id:card.index,filename:card.filename})))()`),
      deck.cards.map((card) => ({ id: card.id, filename: card.filename })), `Complete cached ${deck.id} manifest`);
  }

  // Clear the HTTP cache, not CacheStorage, and keep normal SW-controlled reloads:
  // forced hard reloads bypass the SW and do not represent ordinary offline PWA usage.
  await browser.send('Network.enable');
  await browser.send('Network.clearBrowserCache');
  await browser.send('Debugger.enable');
  await stopServer(); // Bounded owned-process exit confirmation, shared with final cleanup.
  await confirmConnectionRefused(origin); // Independent Node TCP evidence, before CDP offline.
  checks++;
  await browser.send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });

  const responses = new Map();
  const parsed = new Set();
  let loads = 0;
  const record = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Page.loadEventFired') loads++;
    if (message.method === 'Network.responseReceived') {
      const response = message.params.response;
      if (response.url.startsWith(`${origin}/`)) responses.set(new URL(response.url).pathname, response);
    }
    if (message.method === 'Debugger.scriptParsed' && message.params.isModule && message.params.url.startsWith(`${origin}/`)) {
      parsed.add(new URL(message.params.url).pathname);
    }
  };
  browser.socket.addEventListener('message', record);
  try {
    await browser.send('Page.reload', { ignoreCache: false });
    await waitFor(() => loads > 0, 'offline reload document load event');
    await browser.wait(`Boolean(document.querySelector('#tile-new')) && Boolean(navigator.serviceWorker.controller) && !navigator.onLine`, 'offline SW-controlled application bootstrap');
    equal(await observe('navigator.onLine'), false, 'CDP reports offline');
    for (const path of ['/', ...modules]) {
      // CDP events precede the DOM bootstrap; these must be actual reload responses.
      equal(responses.get(path)?.fromServiceWorker, true, `Offline reload serves ${path} through SW`);
      equal(responses.get(path)?.status, 200, `Offline successful response ${path}`);
    }
    equal(modules.every((path) => parsed.has(path)), true, 'Actual module URLs parsed on offline reload (no synthetic imports)');

    await click('#tile-new');
    await fill('#question', 'What remains available offline?');
    await click('[data-deck-id="alpha"]');
    await click('[data-count="3"]');
    await click('[data-selection-mode="choose"]');
    equal(await observe('document.querySelectorAll("[data-choose-card-id]").length'), 8, 'Offline full fixture gallery');
    await fill('#chosen-search', 'aLpHa cArD 2');
    equal(await observe('Array.from(document.querySelectorAll("[data-choose-card-id]"), e => e.dataset.chooseCardId)'), ['2'], 'Offline case-insensitive search');
    await choose('2');
    await fill('#chosen-search', '');
    await choose('5');
    await choose('1');
    await selection(['2', '5', '1']);
    await click('[data-remove-chosen-card-id="2"]');
    await selection(['5', '1']);
    equal(await observe('document.querySelector("#start-draw").disabled'), true, 'Incomplete offline selection cannot start');
    await choose('2');
    await selection(['5', '1', '2']);
    await click('[data-move-chosen-card-id="1"][data-move-offset="-1"]');
    await selection(['1', '5', '2']);
    equal(await observe('document.querySelector("#start-draw").disabled'), false, 'Exact offline selection can start');

    // Read-only DOM instrumentation: capture insertion before paint and the first rAF.
    await observe(`(() => {
      const snapshot = () => ({
        cards: Array.from(document.querySelectorAll('.draw-cards--chosen .card-slot'), slot => {
          const inner = getComputedStyle(slot.querySelector('.card-inner'));
          const front = getComputedStyle(slot.querySelector('.card-face-front'));
          const back = getComputedStyle(slot.querySelector('.card-face-back'));
          return {name:slot.querySelector('.card-face-front img').alt, revealed:slot.classList.contains('revealed'),
            innerTransform:inner.transform, frontTransform:front.transform,
            innerTransition:inner.transitionDuration, frontTransition:front.transitionDuration,
            innerAnimation:inner.animationName, frontAnimation:front.animationName,
            frontDisplay:front.display, frontVisibility:front.visibility, frontOpacity:front.opacity, backDisplay:back.display};
        }),
        revealAll:!!document.querySelector('#reveal-all'),
        interpretation:document.querySelector('#interpretation')?.value,
        saveReady:!!document.querySelector('#save-reading') && !document.querySelector('#save-reading').disabled
      });
      window.__offlineFirstChosen = {};
      const observer = new MutationObserver(() => {
        if (!document.querySelector('.draw-cards--chosen')) return;
        observer.disconnect();
        window.__offlineFirstChosen.inserted = snapshot();
        requestAnimationFrame(() => { window.__offlineFirstChosen.firstFrame = snapshot(); });
      });
      observer.observe(document.querySelector('#app'), {childList:true, subtree:true});
    })()`);
    await click('#start-draw');
    await browser.wait('Boolean(window.__offlineFirstChosen.firstFrame)', 'offline first chosen render opportunity');
    const ids = ['1', '5', '2'];
    const chosen = ids.map((id) => decks[0].cards.find((card) => card.id === id));
    const names = chosen.map((card) => card.name);
    const interpretation = 'Cards (3):\n- 1. Alpha Card 1\n- 2. Alpha Card 5\n- 3. Alpha Card 2\n';
    for (const [stage, snapshot] of Object.entries(await observe('window.__offlineFirstChosen'))) {
      equal(snapshot.cards.map((card) => card.name), names, `${stage}: exact offline fronts`);
      for (const card of snapshot.cards) equal(card, {
        name:card.name, revealed:true, innerTransform:'none', frontTransform:'none',
        innerTransition:'0s', frontTransition:'0s', innerAnimation:'none', frontAnimation:'none',
        frontDisplay:'grid', frontVisibility:'visible', frontOpacity:'1', backDisplay:'none',
      }, `${stage}: face-up immediately, no flip`);
      equal(snapshot.revealAll, false, `${stage}: no Reveal All`);
      equal(snapshot.interpretation, interpretation, `${stage}: immediate offline interpretation`);
      equal(snapshot.saveReady, true, `${stage}: immediate offline save`);
    }
    const decodedFronts = async (selector) => observe(`Promise.all(Array.from(document.querySelectorAll(${JSON.stringify(selector)}), async img => {
      await img.decode(); return {path:new URL(img.currentSrc).pathname, decoded:img.complete && img.naturalWidth > 0};
    }))`);
    const expectedFronts = chosen.map((card) => ({ path:card.imagePath, decoded:true }));
    equal(await decodedFronts('.draw-cards--chosen .card-face-front img'), expectedFronts, 'Exact chosen front resources decode offline');
    const savedInterpretation = `${interpretation}\nSaved with no server or network.`;
    await fill('#interpretation', savedInterpretation);
    await click('#save-reading');
    await browser.wait('location.pathname.startsWith("/reading/")', 'offline saved detail');
    const stored = await observe('JSON.parse(localStorage.getItem("card_reader_readings"))');
    equal(stored.length, 1, 'One offline persisted reading');
    const saved = stored[0];
    assert.match(saved.id, /^r-\d+$/); checks++;
    equal(Number.isFinite(Date.parse(saved.createdAt)), true, 'Persisted creation timestamp');
    equal(saved, {
      id:saved.id, createdAt:saved.createdAt, question:'What remains available offline?',
      deckId:'alpha', deckLabel:'Alpha Fixture', cardCount:3,
      cards:chosen.map((card, index) => ({id:card.id,name:card.name,filename:card.filename,imagePath:card.imagePath,position:index + 1})),
      interpretation:savedInterpretation,
    }, 'Exact offline persisted IDs, positions, resources and interpretation');
    const detail = async () => {
      equal(await observe('Array.from(document.querySelectorAll("[data-reading-card] .card-face-front img"), img => img.alt)'), names, 'Offline detail front order');
      equal(await observe('document.querySelector(".reading-detail-interpretation").innerText'), savedInterpretation, 'Offline detail interpretation');
      equal(await decodedFronts('[data-reading-card] .card-face-front img'), expectedFronts, 'Offline detail fronts decode');
    };
    await detail();
    if (await observe('document.querySelector("#header-menu-toggle").getClientRects().length > 0')) await click('#header-menu-toggle');
    await click('[data-header-nav="/history"]');
    await browser.wait('location.pathname === "/history"', 'offline history navigation');
    equal(await observe('Array.from(document.querySelectorAll(".journal-thumb"), img => img.alt)'), names, 'Offline history exact order');
    equal(await decodedFronts('.journal-thumb'), expectedFronts, 'Offline history exact front resources decode');
    await click(`[data-reading-id="${saved.id}"]`);
    await detail();
    responses.clear();
    const previousLoads = loads;
    await browser.send('Page.reload', { ignoreCache:false });
    await waitFor(() => loads > previousLoads, 'offline persistent detail document load event');
    await browser.wait('Boolean(document.querySelector("[data-reading-card]")) && Boolean(navigator.serviceWorker.controller) && !navigator.onLine', 'offline persistent detail reload through SW');
    equal(responses.get(`/reading/${saved.id}`)?.fromServiceWorker, true, 'Persistent detail document reload served by SW');
    await detail();
    console.log(`PASS: cached-offline chosen-reading Chrome journey (${checks} assertions; complete 2x8 installation, confirmed server exit/refusal, SW reload and actual modules, first face-up frames, decoded fronts, save/history/persistent detail).`);
  } finally {
    browser.socket.removeEventListener('message', record);
  }
});
