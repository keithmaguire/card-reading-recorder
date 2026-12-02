// Parent-only: real private Pages artifact/profile; no application/API overrides.
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { withBrowserFixture } from './browser-fixture.mjs';
await withBrowserFixture(async (browser, { origin, base, decks, stopServer }) => {
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1200, deviceScaleFactor: 1, mobile: false });
  assert.equal(base, '/card-reading-recorder/');
  for (const path of ['history', 'missing.js', 'api/decks']) {
    assert.equal((await fetch(origin + base + path)).status, 404, `static-only ${path}`);
  }
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const route = path => origin + base + '#' + path;
  const go = async path => {
    await browser.send('Page.navigate', { url: route(path) });
    await browser.wait(`location.hash === ${JSON.stringify('#' + path)}`, `route ${path}`);
  };
  // Only unrelated sentinels are manually cached. Reinstall the real worker so
  // preservation is tested across activation, not merely after initial install.
  const sentinels = ['unrelated-app-private', 'card-reader-app-shell-v30', 'card-reader-deck-assets-v3'];
  await browser.wait('Boolean(navigator.serviceWorker.controller)', 'initial worker control');
  await browser.evaluate(`(async () => {
    for (const name of ${JSON.stringify(sentinels)}) {
      await (await caches.open(name)).put('/owned-sentinel', new Response(name));
    }
    for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
    const registration = await navigator.serviceWorker.register('./sw.js');
    await new Promise((resolve, reject) => {
      const worker = registration.installing || registration.waiting || registration.active;
      const check = () => { if (worker.state === 'activated') resolve(); else if (worker.state === 'redundant') reject(new Error('worker redundant')); };
      worker.addEventListener('statechange', check); check();
    });
  })()`);
  const checkSentinels = async () => {
    assert.deepEqual(await browser.evaluate(`Promise.all(${JSON.stringify(sentinels)}.map(async name => {
      if (!(await caches.keys()).includes(name)) return null;
      return (await (await caches.open(name)).match('/owned-sentinel'))?.text();
    }))`), sentinels, 'unrelated and root caches preserved');
  };
  await checkSentinels();
  const reading = { id: 'pages-fixture', createdAt: '2026-11-21T12:00:00Z', question: 'Pages fixture', deckId: decks[0].id, deckLabel: decks[0].label, cardCount: 2, interpretation: 'Owned fixture', cards: decks[0].cards.slice(0, 2).map((c, i) => ({ id: c.id, name: c.name, filename: c.filename, position: i + 1, imagePath: i ? origin + c.imagePath : c.imagePath })) };
  const stored = JSON.stringify([reading]);
  await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(stored)})`);
  // A changed document query forces real bootstrap after fixture seeding;
  // changing only the hash would route against the old in-memory History.
  await browser.send('Page.navigate', { url: origin + base + '?rehydrate=legacy#/reading/pages-fixture' });
  await browser.wait('Boolean(document.querySelector("#share-reading"))', 'rehydrated legacy detail');
  const decoded = async selector => browser.wait(`(() => { const images = [...document.querySelectorAll(${JSON.stringify(selector)})]; return images.length > 0 && images.every(i => i.complete && i.naturalWidth > 0); })()`, 'decoded actual cards');
  async function checkLegacy() {
    await go('/reading/pages-fixture');
    await browser.wait('Boolean(document.querySelector("#share-reading"))', 'legacy detail');
    await decoded('.reading-detail-cards img');
    assert.equal(await browser.evaluate(`Array.from(document.querySelectorAll('.reading-detail-cards img')).every(i => new URL(i.src).origin === location.origin && new URL(i.src).pathname.startsWith(${JSON.stringify(base + 'decks/')}))`), true, 'legacy images bounded to artifact');
    await browser.click('#share-reading');
    await browser.wait('Boolean(document.querySelector("[data-email-link]"))', 'text prepared');
    assert.match(await browser.evaluate('document.querySelector("[data-email-link]").href'), /^mailto:/);
    await browser.click('[data-preview-mode="save-html"]');
    try { await browser.wait('Boolean(document.querySelector(".share-html-preview"))', 'HTML prepared'); }
    catch (error) { console.error(await browser.evaluate('({hash:location.hash,preview:document.querySelector("#share-preview-frame")?.innerText,selected:document.querySelector("[data-preview-mode].selected")?.dataset.previewMode})')); throw error; }
    const html = await browser.evaluate('document.querySelector(".share-html-preview").srcdoc');
    assert.equal((html.match(/src="data:image\//g) || []).length, 2);
    assert.deepEqual(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings")).find(r => r.id === "pages-fixture")'), reading, 'share does not mutate legacy record');
    // A real document reload closes the share modal without internal app calls.
    await browser.send('Page.reload', { ignoreCache: true });
    await browser.wait('Boolean(document.querySelector("#share-reading"))', 'detail reload');
  }
  await checkLegacy();
  const saved = () => browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings"))');
  async function start(mode, question) {
    await go('/');
    await browser.click('#tile-new');
    await browser.fill('#question', question);
    await browser.press('Enter');
    assert.equal(await browser.evaluate('document.querySelector("#question").value'), question + '\n', 'native Enter inserts newline');
    assert.notEqual(await browser.evaluate('location.hash'), '#/draw', 'Enter does not submit');
    await browser.send('Input.insertText', { text: 'Second line' });
    await browser.click('[data-deck-id="alpha"]');
    await browser.click('[data-count="2"]');
    await browser.click(`[data-selection-mode="${mode}"]`);
    if (mode === 'choose') for (const id of ['3', '1']) await browser.click(`[data-choose-card-id="${id}"]`);
    await browser.tabTo('#start-draw');
    await browser.press('Enter');
    await browser.wait('location.hash === "#/draw" && Boolean(document.querySelector("#interpretation"))', `${mode} start`);
    if (mode === 'random') { await browser.tabTo('#reveal-all'); await browser.press('Enter'); }
    try { await decoded('.draw-cards .card-face-front img'); } catch (error) {
      console.error(await browser.evaluate('({hash:location.hash,images:[...document.querySelectorAll(".draw-cards img")].map(i=>({src:i.src,complete:i.complete,width:i.naturalWidth})),body:document.querySelector("#app").innerText})'));
      throw error;
    }
    assert.equal(await browser.evaluate('document.querySelectorAll(".card-slot.revealed").length'), 2);
    if (mode === 'choose') {
      await browser.wait('JSON.parse(localStorage.getItem("card_reader_unfinished"))?.drawnCards?.length === 2', 'debounced chosen snapshot');
      assert.deepEqual(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_unfinished")).drawnCards.map(c => c.id)'), ['3', '1']);
    }
  }
  await start('random', 'Online random');
  await browser.fill('#interpretation', 'First saved interpretation');
  await browser.click('#save-reading');
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'saved random');
  const original = (await saved()).find(r => r.id !== reading.id);
  assert.equal(original.interpretation, 'First saved interpretation');
  assert.equal(original.question, 'Online random\nSecond line');
  await browser.click('#edit-interpretation');
  await browser.fill('#saved-interpretation', 'Edited interpretation');
  await browser.click('#save-interpretation');
  await browser.wait('!document.querySelector("#saved-interpretation")', 'editor saved');
  const edited = (await saved()).find(r => r.id === original.id);
  assert.equal(edited.editTimestamps.length, (original.editTimestamps || []).length + 1);
  assert.ok(Number.isFinite(Date.parse(edited.editTimestamps.at(-1))));
  assert.deepEqual(edited, { ...original, interpretation: 'Edited interpretation', editTimestamps: edited.editTimestamps });
  await browser.send('Page.reload', { ignoreCache: true });
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'edited reload');
  assert.deepEqual((await saved()).find(r => r.id === original.id), edited);
  await go('/settings');
  await browser.click('#clear-cache');
  const deploymentId = `repo-${Array.from(base, c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}-`;
  await browser.wait(`(async () => !(await caches.keys()).includes(${JSON.stringify(deploymentId + 'card-reader-deck-assets-v3')}))()`, 'Settings removes only deployment deck cache');
  await checkSentinels();
  // Selecting the deck must repair readiness through the application itself.
  await start('choose', 'Online chosen recaches deck');
  await browser.fill('#interpretation', 'Chosen saved');
  await browser.click('#save-reading');
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'chosen saved');
  const chosen = (await saved()).find(r => r.question === 'Online chosen recaches deck\nSecond line');
  assert.deepEqual(chosen.cards.map(c => c.id), ['3', '1']);
  const catalog = await (await fetch(origin + base + 'decks/catalog.json')).json();
  const definition = catalog.find(d => d.id === 'alpha');
  const manifest = await (await fetch(origin + definition.manifestPath)).json();
  const deckAssets = [base + 'decks/catalog.json', definition.manifestPath, definition.cardback, ...manifest.cards.map(c => definition.basePath + '/' + c.filename)];
  // Discover the complete installed shell, including dynamically consumed modules.
  const shellAssets = await browser.evaluate(`(async () => (await (await caches.open(${JSON.stringify(deploymentId + 'card-reader-app-shell-v37')})).keys()).map(r => r.url))()`);
  assert.ok(shellAssets.length > 20, 'installed shell inventory');
  for (const asset of ['', 'app.js', 'styles.css', 'deployment.js', 'deployment-config.js', 'worker-config.js', 'reading-draft.js', 'reading-storage.js', 'storage/index.js', 'storage/local.js', 'dialog-lifecycle.js', 'saved-interpretation.js', 'unfinished-draft.js', 'draft-card-names.js', 'practice-generator.js', 'reading-validation.js', 'chosen-cards-ui.js', 'deck-cache.js', 'app-core.js', 'app-ui.js', 'app-share.js', 'design/styles.css', 'design/layout.js', 'design/portable.js', 'manifest.webmanifest', 'icons/icon-192.svg', 'icons/icon-512.svg']) {
    assert.ok(shellAssets.includes(origin + base + asset), `installed shell includes ${asset || 'document'}`);
  }
  await browser.wait(`(async () => {
    const shell = await caches.open(${JSON.stringify(deploymentId + 'card-reader-app-shell-v37')});
    const deck = await caches.open(${JSON.stringify(deploymentId + 'card-reader-deck-assets-v3')});
    return (await Promise.all(${JSON.stringify(shellAssets)}.map(async p => (await shell.match(p))?.ok))).every(Boolean)
      && (await Promise.all(${JSON.stringify(deckAssets)}.map(async p => (await deck.match(p))?.ok))).every(Boolean);
  })()`, 'complete installed shell/catalog/manifest/cardback/all selected cards');
  await browser.send('Network.clearBrowserCache');
  await stopServer();
  await new Promise((resolve, reject) => {
    const url = new URL(origin);
    const socket = connect({ host: url.hostname, port: Number(url.port) });
    socket.setTimeout(2000);
    socket.once('connect', () => { socket.destroy(); reject(new Error('Server still reachable')); });
    socket.once('timeout', () => { socket.destroy(); reject(new Error('Shutdown probe timeout')); });
    socket.once('error', error => error.code === 'ECONNREFUSED' ? resolve() : reject(error));
  });
  await browser.send('Page.reload', { ignoreCache: true });
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'stopped-host bootstrap');
  await checkLegacy();
  await start('choose', 'Offline chosen');
  await browser.fill('#interpretation', 'Offline usable editor');
  await browser.press('Enter');
  assert.equal(await browser.evaluate('document.querySelector("#interpretation").value'), 'Offline usable editor\n');
  await browser.click('#save-reading');
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'offline save');
  await browser.click('#edit-interpretation');
  await browser.fill('#saved-interpretation', 'Offline edited');
  await browser.click('#save-interpretation');
  const offline = (await saved()).find(r => r.question === 'Offline chosen\nSecond line');
  assert.equal(offline.interpretation, 'Offline edited');
  assert.equal(offline.editTimestamps.length, 1);
  await browser.send('Page.reload', { ignoreCache: true });
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'offline edited reload');
  await decoded('.reading-detail-cards img');
  assert.deepEqual((await saved()).find(r => r.id === offline.id), offline);
  await start('random', 'Offline random');
  await browser.fill('#interpretation', 'Offline random editor');
  await checkSentinels();
  assert.equal(browser.requestedUrls.some(url => new URL(url).pathname.includes('/api/')), false);
  assert.equal(browser.requestedUrls.filter(url => /^https?:/.test(url)).every(url => new URL(url).origin === origin && new URL(url).pathname.startsWith(base)), true, 'all browser requests bounded to private artifact');
  console.log(JSON.stringify({ status: 'PASS', journey: 'Pages static404/random/chosen/native-newline/save/edit/reload/cache-isolation/legacy-share/complete-install/HTTP-cache-clear/stopped-host', shellAssets, deckAssets, requests: browser.requestedUrls }));
}, { pages: true });
