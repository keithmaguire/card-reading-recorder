import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { fixtureDecks, waitFor, withBrowserFixture } from './browser-fixture.mjs';

// Real installation/cache/navigation journey: no generator or CacheStorage mocks.
await withBrowserFixture(async (browser, { origin, stopServer }) => {
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1200, deviceScaleFactor: 1, mobile: false });
  let checks = 0;
  const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const value = () => browser.evaluate('document.querySelector("#question").value');
  const home = () => browser.click('[data-header-nav="/"]');
  await browser.wait('Boolean(navigator.serviceWorker.controller)', 'service-worker control');
  await browser.wait(`(async () => {
    const assets = ['/practice-generator.js', '/app.js', '/decks/catalog.json',
      '/decks/alpha/alpha.json', '/decks/alpha/cardback.jpg',
      ...Array.from({length:8}, (_, i) => '/decks/alpha/card-' + (i + 1) + '.png')];
    return (await Promise.all(assets.map(async path => (await caches.match(path))?.ok))).every(Boolean);
  })()`, 'genuine generator and complete deck installation');
  equal((await fetch(`${origin}/decks/catalog.json`).then(response => response.json())).map(deck => deck.id), ['alpha', 'beta'], 'Developer-published custom catalog');
  equal((await fetch(`${origin}/api/decks`)).status, 404, 'Static host has no discovery API');
  equal(browser.requestedUrls.some(url => new URL(url).pathname === '/api/decks'), false, 'Browser does not request discovery API');
  const legacy = {
    id: 'legacy-enquiry', createdAt: '2026-01-01T12:00:00.000Z',
    question: 'An existing enquiry\n\nWill I find my ring?',
    deckId: 'alpha', deckLabel: 'Alpha Fixture', cardCount: 1,
    cards: [{ id: '1', name: fixtureDecks[0].cards[0].name, filename: 'card-1.png',
      imagePath: '/decks/alpha/card-1.png', position: 1 }], interpretation: 'Existing interpretation',
  };
  await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify([legacy]))})`);
  await browser.send('Page.reload', { ignoreCache: false });
  await browser.wait('document.querySelector("#tile-history")?.textContent.includes("1 reading saved")', 'existing enquiry loaded into real app state');
  equal(await browser.evaluate(`(async () => {
    const { generate } = await import('/practice-generator.js');
    return [0, 0.999].map(presentation => {
      let index = 0;
      return generate({ rng: () => index++ === 0 ? presentation : 0 });
    });
  })()`), ['She', 'He'].map(pronoun => ({
    description: `The querent is a ${pronoun === 'She' ? 'woman' : 'man'} in ${pronoun === 'She' ? 'her' : 'his'} late teens, impeccably dressed, with a navy-blue scarf.`,
    question: `${pronoun} asks: Will my brother marry their present companion? I am asking about marriage itself, not simply the continuation of the relationship.`,
  })), 'Real cached module introduces both one-sentence presentations');
  await browser.click('#tile-practice');
  const generated = await value();
  equal(generated.includes('\n\n'), true, 'Description and question paragraphs');
  const [description, question] = generated.split('\n\n');
  equal(question.startsWith(`${/\bman\b/.test(description) ? 'He' : 'She'} asks: `), true, 'Prefill introduction matches querent');
  equal((generated.match(/\b(?:He|She) asks: /g) || []).length, 1, 'Introduction occurs exactly once');
  equal(await browser.evaluate('document.activeElement.id'), 'question', 'Fresh question focus');
  equal(await browser.evaluate('document.querySelector("#home-step-deck").classList.contains("step-hidden")'), false, 'Prefill discloses deck step');
  await browser.press('Enter');
  equal(await browser.evaluate('location.pathname'), '/practice', 'Question Enter never starts');
  equal((await value()).length, generated.length + 1, 'Native textarea inserts exactly one newline');
  const edited = generated + '\nEdited consultation: café <test> & Unicode ✦';
  await browser.fill('#question', edited);

  await browser.send('Network.enable');
  await browser.send('Network.clearBrowserCache');
  await stopServer();
  await new Promise((resolve, reject) => {
    const url = new URL(origin);
    const socket = connect({ host: url.hostname, port: Number(url.port) });
    socket.setTimeout(2000);
    socket.once('connect', () => { socket.destroy(); reject(new Error('Server still reachable')); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error('Shutdown probe timed out')); });
    socket.once('error', error => error.code === 'ECONNREFUSED' ? resolve() : reject(error));
  });
  await browser.send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await browser.wait('!navigator.onLine', 'offline event');
  equal(await value(), edited, 'Offline event retains edited text');
  await browser.click('[data-deck-id="alpha"]');
  await browser.click('[data-count="3"]');
  await browser.click('[data-selection-mode="choose"]');
  for (const id of ['3', '1', '2']) await browser.click(`[data-choose-card-id="${id}"]`);
  await browser.tabTo('#start-draw');
  await browser.press('Enter');
  await browser.wait('location.pathname === "/draw"', 'offline chosen start');
  equal(await browser.evaluate('document.querySelectorAll(".card-slot.revealed").length'), 3, 'Chosen cards face up');
  await browser.fill('#interpretation', 'Offline practice interpretation');
  await browser.click('#edit-setup');
  equal(await value(), edited, 'Back to practice retains consultation');
  await browser.click('#return-reading');
  await browser.wait('location.pathname === "/draw"', 'history return to active reading');
  equal(await browser.evaluate('document.querySelector("#interpretation").value'), 'Offline practice interpretation', 'Interpretation survives resume');
  await browser.click('#save-reading');
  await browser.wait('location.pathname.startsWith("/reading/")', 'offline saved detail');
  const saved = await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings"))[0]');
  equal(saved.question, edited, 'Full combined edited text persisted');
  equal(saved.cards.map(card => card.id), ['3', '1', '2'], 'Chosen order persisted');
  equal(Object.hasOwn(saved, 'practice'), false, 'No practice schema');
  equal(await browser.evaluate('document.querySelector(".reading-detail-panel h2").textContent'), edited, 'Saved detail displays introduced question verbatim');
  equal(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings")).find(r => r.id === "legacy-enquiry")'), legacy, 'Generation and saving leave existing enquiry unchanged');
  await browser.click('[data-header-nav="/settings"]');
  await browser.click('#share-archive');
  await browser.click('[data-preview-mode="save-html"]');
  await browser.wait('Boolean(document.querySelector(".share-html-preview"))', 'archive HTML preview');
  equal(await browser.evaluate(`(() => {
    const html = document.querySelector('.share-html-preview').srcdoc;
    return Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('h1'), e => e.textContent);
  })()`), [edited, legacy.question], 'Real archive includes introduced and untouched legacy enquiry text');
  await browser.click('[data-share="close"]');

  await home();
  await browser.click('#tile-new');
  equal(await value(), '', 'Ordinary new reading remains empty');
  await browser.fill('#question', 'Ordinary multiline\nquestion');
  await browser.click('[data-deck-id="alpha"]');
  await browser.tabTo('#start-draw');
  await browser.press('Enter');
  await browser.wait('location.pathname === "/draw"', 'ordinary native primary start');
  await browser.fill('#interpretation', 'Keep ordinary interpretation');
  await browser.click('#edit-setup');
  equal(await value(), 'Ordinary multiline\nquestion', 'Ordinary Edit setup preserves question');
  await browser.click('#return-reading');
  equal(await browser.evaluate('document.querySelector("#interpretation").value'), 'Keep ordinary interpretation', 'Ordinary unchanged return preserves interpretation');
  await browser.click('#fresh-reading');
  equal(await value(), '', 'Explicit fresh ordinary action clears question');
  await home();
  await browser.click('#tile-practice');
  equal((await value()).includes('\n\n'), true, 'Fresh consultation generated with server stopped');
  await browser.click('[data-deck-id="alpha"]');
  await browser.click('[data-count="1"]');
  await browser.click('#start-draw');
  await browser.wait('location.pathname === "/draw"', 'offline random start');
  equal(await browser.evaluate('document.querySelectorAll(".draw-cards .card-slot").length'), 1, 'Random practice card count');
  await browser.click('#fresh-reading');
  equal((await value()).includes('\n\n'), true, 'Explicit fresh practice generates consultation');

  let loads = 0;
  const onLoad = ({ data }) => { if (JSON.parse(data).method === 'Page.loadEventFired') loads++; };
  browser.socket.addEventListener('message', onLoad);
  await browser.send('Page.navigate', { url: `${origin}/practice` });
  await waitFor(() => loads > 0, 'server-unreachable practice document load');
  // Chrome may reset navigator.onLine for a new document; the server remains stopped.
  await browser.wait('location.pathname === "/practice" && Boolean(document.querySelector("#question"))', 'direct offline practice navigation bootstrap');
  equal((await value()).includes('\n\n'), true, 'Direct offline route has generated text');
  const beforeReload = loads;
  await browser.send('Page.reload', { ignoreCache: false });
  await waitFor(() => loads > beforeReload, 'server-unreachable practice reload event');
  await browser.wait('Boolean(document.querySelector("#question"))', 'offline practice reload');
  browser.socket.removeEventListener('message', onLoad);
  equal((await value()).includes('\n\n'), true, 'Offline reload has fresh consultation');
  equal(browser.requestedUrls.some(url => new URL(url).pathname === '/api/decks'), false, 'No API requests through complete reading/reload journey');
  assert.equal(checks, 31, 'Complete practice journey retains all 31 checks');
  console.log(`Practice Query browser journey passed: ${checks} checks (real server stopped, HTTP cache cleared, offline SW navigation).`);
});
