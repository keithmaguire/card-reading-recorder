import assert from 'node:assert/strict';
import { waitFor, withBrowserFixture } from './browser-fixture.mjs';

await withBrowserFixture(async (browser, { decks }) => {
  let checks = 0;
  const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const observe = (expression) => browser.evaluate(expression);
  const click = (selector) => browser.click(selector);
  const fill = (selector, text) => browser.fill(selector, text);
  const choose = (id) => click(`[data-choose-card-id="${id}"]`);
  const mode = (value) => click(`[data-selection-mode="${value}"]`);
  const count = (value) => click(`[data-count="${value}"]`);
  const selection = async (ids) => {
    equal(await observe(`Array.from(document.querySelectorAll('.chosen-selection-item'), e => ({id:e.dataset.cardId, label:e.querySelector('.chosen-selection-name').textContent}))`),
      ids.map((id, index) => ({ id, label: `Position ${index + 1}: Alpha Card ${id}` })), 'Exact chosen order and consecutive positions');
  };
  const startDisabled = async (expected) => equal(await observe('document.querySelector("#start-draw").disabled'), expected, 'Start availability');
  const setup = async () => {
    await fill('#question', 'Where should this journey lead?');
    await click('[data-deck-id="alpha"]');
    await count(3);
  };
  const nav = async (path) => {
    if (await observe('document.querySelector("#header-menu-toggle").getClientRects().length > 0')) {
      await click('#header-menu-toggle');
    }
    await click(`[data-header-nav="${path === '/new' ? '/' : path}"]`);
    if (path === '/new') await click('#tile-new');
    await browser.wait(`location.pathname === ${JSON.stringify(path)}`, `navigation to ${path}`);
  };
  const zoom = async (selector, name, imagePath) => {
    await click(selector);
    await browser.wait('Boolean(document.querySelector("#card-viewer-backdrop"))', 'face-up zoom');
    equal(await observe('document.querySelector(".card-zoom-image").alt'), name, 'Zoom shows exact front');
    equal(await observe('Boolean(document.querySelector("#card-viewer-flip"))'), false, 'Face-up zoom has no flip control');
    await browser.wait('document.querySelector(".card-zoom-image").complete && document.querySelector(".card-zoom-image").naturalWidth > 0', 'zoom image');
    equal(await observe('new URL(document.querySelector(".card-zoom-image").currentSrc).pathname'), imagePath, 'Zoom loads exact fixture front resource');
    // Backdrop click away from the figure closes the viewer through its normal DOM handler.
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 5, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 5, button: 'left', clickCount: 1 });
    await browser.wait('!document.querySelector("#card-viewer-backdrop")', 'zoom dismissal');
  };

  await click('#tile-new');
  equal(await observe('document.querySelector("#question").value'), '', 'Fresh question');
  equal(await observe('document.activeElement === document.querySelector("#question")'), true, 'Fresh question focused before filling');
  equal(await observe('document.querySelector("[data-selection-mode=random]").getAttribute("aria-pressed")'), 'true', 'Random is default');
  await setup();
  await mode('choose');
  equal(await observe('Array.from(document.querySelectorAll("[data-choose-card-id]"), e => e.textContent.includes("Alpha Card"))'), Array(8).fill(true), 'Only active deck in gallery');
  await startDisabled(true);
  await fill('#chosen-search', 'aLpHa cArD 2');
  equal(await observe('document.activeElement === document.querySelector("#chosen-search")'), true, 'Gallery search retains focus while editing');
  await observe('window.dispatchEvent(new Event("offline"))');
  await browser.wait('document.querySelector(".section-header .pill.offline")?.textContent === "Offline"', 'offline network badge');
  await observe('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  equal(await observe('document.activeElement === document.querySelector("#chosen-search")'), true, 'Offline network refresh preserves gallery search focus');
  await observe('window.dispatchEvent(new Event("online"))');
  await browser.wait('document.querySelector(".section-header .pill.online")?.textContent === "Online"', 'online network badge');
  await observe('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  equal(await observe('document.activeElement === document.querySelector("#chosen-search")'), true, 'Network refresh preserves gallery search focus');
  equal(await observe('Array.from(document.querySelectorAll("[data-choose-card-id]"), e => e.dataset.chooseCardId)'), ['2'], 'Case-insensitive display-name search');
  await choose('2');
  await fill('#chosen-search', 'no matching card');
  equal(await observe('document.querySelector(".chosen-no-results").textContent'), 'No cards match your search.', 'Explicit no-results state');
  await selection(['2']);
  await fill('#chosen-search', '');
  equal(await observe('document.querySelectorAll("[data-choose-card-id]").length'), 8, 'Clear search restores gallery');
  await choose('5');
  await choose('1');
  await selection(['2', '5', '1']);
  await startDisabled(false);
  await choose('2');
  await selection(['2', '5', '1']);
  equal(await observe('document.querySelector("#chosen-availability").textContent.includes("already selected")'), true, 'Duplicate selection guidance');
  await choose('8');
  await selection(['2', '5', '1']);
  equal(await observe('document.querySelector("#chosen-availability").textContent.includes("Selection is full")'), true, 'Excess selection guidance');
  await click('[data-move-chosen-card-id="1"][data-move-offset="-1"]');
  await selection(['2', '1', '5']);
  await click('[data-move-chosen-card-id="2"][data-move-offset="1"]');
  await selection(['1', '2', '5']);
  await click('[data-remove-chosen-card-id="2"]');
  await selection(['1', '5']);
  await startDisabled(true);
  await choose('2');
  await selection(['1', '5', '2']);
  equal(await observe('Array.from(document.querySelectorAll("[data-choose-card-id][aria-pressed=true]"), e => [e.dataset.chooseCardId,e.querySelector(".chosen-card-state").textContent])'),
    [['1', 'Selected position 1'], ['2', 'Selected position 3'], ['5', 'Selected position 2']], 'Gallery exposes exact positions');

  await count(4);
  await selection(['1', '5', '2']);
  await startDisabled(true);
  await choose('6');
  await startDisabled(false);
  await count(3);
  await selection(['1', '5', '2', '6']);
  await startDisabled(true);
  await click('[data-remove-chosen-card-id="6"]');
  await startDisabled(false);
  await fill('#chosen-search', 'AlPhA');
  await mode('random');
  await mode('choose');
  await selection([]);
  equal(await observe('document.querySelector("#chosen-search").value'), 'AlPhA', 'Mode switch preserves search');
  equal(await observe('document.querySelector("#question").value'), 'Where should this journey lead?', 'Mode switch preserves question');
  equal(await observe('document.querySelector("[data-deck-id=alpha]").getAttribute("aria-pressed")'), 'true', 'Mode switch preserves deck');
  equal(await observe(`document.querySelector('[data-count="3"]').getAttribute('aria-pressed')`), 'true', 'Mode switch preserves count');
  await choose('1');
  await click('[data-deck-id="beta"]');
  equal(await observe('document.querySelectorAll(".chosen-selection-item").length'), 0, 'Deck change clears choices');
  equal(await observe('document.querySelector("#chosen-search").value'), '', 'Deck change clears search');
  equal(await observe('Array.from(document.querySelectorAll(".chosen-card-name"), e => e.textContent)'), decks[1].cards.map((c) => c.name), 'New deck only');
  await click('[data-deck-id="alpha"]');
  await choose('1');
  await choose('5');
  await choose('2');
  await selection(['1', '5', '2']);

  // Arm before navigation. MutationObserver observes the newly inserted DOM before paint;
  // its first rAF captures the very next render opportunity, not a settled animation state.
  await observe(`(() => {
    const snapshot = () => ({
      cards: Array.from(document.querySelectorAll('.draw-cards--chosen .card-slot'), slot => {
        const inner = slot.querySelector('.card-inner');
        const front = slot.querySelector('.card-face-front');
        const back = slot.querySelector('.card-face-back');
        const i = getComputedStyle(inner), f = getComputedStyle(front), b = getComputedStyle(back);
        return { name: front.querySelector('img').alt, revealed: slot.classList.contains('revealed'),
          innerTransform:i.transform, frontTransform:f.transform,
          innerTransition:i.transitionDuration, frontTransition:f.transitionDuration,
          innerAnimation:i.animationName, frontAnimation:f.animationName,
          frontDisplay:f.display, frontVisibility:f.visibility, frontOpacity:f.opacity, backDisplay:b.display };
      }),
      revealAll: !!document.querySelector('#reveal-all'),
      interpretation: document.querySelector('#interpretation')?.value,
      saveReady: !!document.querySelector('#save-reading') && !document.querySelector('#save-reading').disabled
    });
    window.__journeyFirstChosen = {};
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.draw-cards--chosen')) return;
      observer.disconnect();
      window.__journeyFirstChosen.inserted = snapshot();
      requestAnimationFrame(() => { window.__journeyFirstChosen.firstFrame = snapshot(); });
    });
    observer.observe(document.querySelector('#app'), {childList:true, subtree:true});
  })()`);
  await click('#start-draw');
  await browser.wait('Boolean(window.__journeyFirstChosen.firstFrame)', 'first chosen render opportunity');
  const expectedNames = ['Alpha Card 1', 'Alpha Card 5', 'Alpha Card 2'];
  const interpretation = 'Cards (3):\n- 1. Alpha Card 1\n- 2. Alpha Card 5\n- 3. Alpha Card 2\n';
  const first = await observe('window.__journeyFirstChosen');
  for (const [stage, snapshot] of Object.entries(first)) {
    equal(snapshot.cards.map((c) => c.name), expectedNames, `${stage}: exact front order`);
    for (const card of snapshot.cards) {
      equal(card, { name: card.name, revealed: true, innerTransform: 'none', frontTransform: 'none',
        innerTransition: '0s', frontTransition: '0s', innerAnimation: 'none', frontAnimation: 'none',
        frontDisplay: 'grid', frontVisibility: 'visible', frontOpacity: '1', backDisplay: 'none' }, `${stage}: static front, hidden back, no flip`);
    }
    equal(snapshot.revealAll, false, `${stage}: no Reveal All`);
    equal(snapshot.interpretation, interpretation, `${stage}: interpretation immediately ready`);
    equal(snapshot.saveReady, true, `${stage}: save immediately ready`);
  }
  // Decoding is separate from first-render styling: lazy images may finish later.
  equal(await observe(`Promise.all(Array.from(document.querySelectorAll('.draw-cards--chosen .card-face-front img'), async img => { await img.decode(); return img.complete && img.naturalWidth > 0; }))`), [true, true, true], 'All chosen front images decode');
  const chosenCards = ['1', '5', '2'].map((id) => decks[0].cards.find((card) => card.id === id));
  equal(await observe(`Array.from(document.querySelectorAll('.draw-cards--chosen .card-face-front img'), img => new URL(img.currentSrc).pathname)`),
    chosenCards.map((card) => card.imagePath), 'Decoded chosen fronts load exact fixture resources in selection order');
  await zoom('[data-reveal="1"]', 'Alpha Card 5', chosenCards[1].imagePath);
  const savedInterpretation = `${interpretation}\nA browser journey interpretation.`;
  await fill('#interpretation', savedInterpretation);
  await click('#save-reading');
  await browser.wait('location.pathname.startsWith("/reading/")', 'saved detail');
  const stored = await observe('JSON.parse(localStorage.getItem("card_reader_readings"))');
  equal(stored.length, 1, 'One saved reading');
  const saved = stored[0];
  assert.match(saved.id, /^r-\d+$/);
  assert.ok(Number.isFinite(Date.parse(saved.createdAt)));
  checks += 2;
  equal(saved, {
    id: saved.id, createdAt: saved.createdAt, question: 'Where should this journey lead?',
    deckId: 'alpha', deckLabel: 'Alpha Fixture', cardCount: 3,
    cards: ['1', '5', '2'].map((id, index) => {
      const card = decks[0].cards.find((c) => c.id === id);
      return { id, name: card.name, filename: card.filename, imagePath: card.imagePath, position: index + 1 };
    }), interpretation: savedInterpretation,
  }, 'Exact mode-neutral saved schema and card order');
  const detail = async () => {
    equal(await observe('Array.from(document.querySelectorAll("[data-reading-card] .card-face-front img"), e => e.alt)'), expectedNames, 'Detail exact order');
    equal(await observe('document.querySelector(".reading-detail-interpretation").innerText'), savedInterpretation, 'Detail interpretation');
    equal(await observe('/choose cards|chosen|random draw/i.test(document.querySelector(".reading-detail-panel").innerText)'), false, 'No saved mode labels');
  };
  await detail();
  await nav('/history');
  equal(await observe('Array.from(document.querySelectorAll(".journal-thumb"), e => e.alt)'), expectedNames, 'History exact order');
  await click(`[data-reading-id="${saved.id}"]`);
  await detail();
  // Reload from persistent storage, not just the in-memory saved reading.
  let loaded = false;
  const observeReload = ({ data }) => { if (JSON.parse(data).method === 'Page.loadEventFired') loaded = true; };
  browser.socket.addEventListener('message', observeReload);
  await browser.send('Page.reload');
  try { await waitFor(() => loaded, 'actual saved-detail document reload'); }
  finally { browser.socket.removeEventListener('message', observeReload); }
  await browser.wait('Boolean(document.querySelector("[data-reading-card]"))', 'reloaded saved detail');
  await detail();

  await nav('/new');
  await setup();
  await mode('choose');
  await choose('3');
  await fill('#chosen-search', 'retain until fresh setup');
  await nav('/history');
  await nav('/new');
  equal(await observe('document.querySelector("#question").value'), '', 'Fresh New Reading clears question');
  equal(await observe('document.querySelector("[data-selection-mode=random]").getAttribute("aria-pressed")'), 'true', 'Fresh New Reading resets random mode');
  await setup();
  await mode('choose');
  await selection([]);
  equal(await observe('document.querySelector("#chosen-search").value'), '', 'Fresh New Reading clears search');
  await mode('random');
  await click('#start-draw');
  await browser.wait('document.querySelectorAll("[data-reveal]").length === 3', 'random draw');
  equal(await observe('document.querySelectorAll("[data-reveal].revealed").length'), 0, 'Random cards start face-down');
  equal(await observe('Boolean(document.querySelector("#reveal-all"))'), true, 'Random Reveal All available');
  const randomNames = await observe('Array.from(document.querySelectorAll("[data-reveal] .card-face-front img"), e => e.alt)');
  equal(new Set(randomNames).size, 3, 'Random cards distinct');
  equal(randomNames.every((name) => decks[0].cards.some((card) => card.name === name)), true, 'Random cards from selected deck');
  await click('[data-reveal="0"]');
  equal(await observe('document.querySelectorAll("[data-reveal].revealed").length'), 1, 'Individual random reveal');
  equal(await observe('Boolean(document.querySelector("#card-viewer-backdrop"))'), false, 'First random click reveals rather than zooms');
  await zoom('[data-reveal="0"]', randomNames[0], decks[0].cards.find((card) => card.name === randomNames[0]).imagePath);
  await click('#reveal-all');
  equal(await observe('document.querySelectorAll("[data-reveal].revealed").length'), 3, 'Reveal All reveals remainder');
  equal(await observe('document.querySelector("#reveal-all")?.hidden ?? true'), true, 'Reveal All no longer actionable');
  await zoom('[data-reveal="2"]', randomNames[2], decks[0].cards.find((card) => card.name === randomNames[2]).imagePath);
  console.log(`PASS: online chosen-reading Chrome journey (${checks} assertions; first inserted state + first render opportunity, separate image decoding, saved/history/detail, resets, random reveal/zoom).`);
});
