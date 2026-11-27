import assert from 'node:assert/strict';
import { verticalBoundsVisible } from './input-visibility.mjs';
import { withBrowserFixture } from './browser-fixture.mjs';

// Read-only, armed before Start. Capture insertion and the first queued frame,
// rather than mistaking an already-settled animation for a static first render.
function armEntry() {
  const visible = e => {
    if (!e || !e.getClientRects().length) return false;
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    for (let node = e; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const snapshot = () => ({
    interpretationVisible: visible(document.querySelector('#interpretation')),
    interpretationEditable: !!document.querySelector('#interpretation')?.matches('textarea:read-write:not(:disabled)'),
    saveVisible: visible(document.querySelector('#save-reading')),
    interpretation: document.querySelector('#interpretation')?.value,
    ready: !!document.querySelector('#interpretation') && !document.querySelector('#interpretation').disabled
      && !!document.querySelector('#save-reading') && !document.querySelector('#save-reading').disabled,
    revealAll: !!document.querySelector('#reveal-all'),
    cards: Array.from(document.querySelectorAll('.draw-cards .card-slot'), slot => {
      const parts = [slot, slot.querySelector('.card-inner'), slot.querySelector('.card-face-front'), slot.querySelector('.card-face-back')];
      return { name: parts[2].querySelector('img').alt, revealed: slot.classList.contains('revealed'),
        entering: slot.classList.contains('entering'), delay: slot.style.animationDelay,
        styles: parts.map(e => { const s = getComputedStyle(e); return {
          transform: s.transform, opacity: s.opacity, display: s.display, visibility: s.visibility,
          animation: s.animationName, transition: s.transitionDuration,
          active: e.getAnimations().filter(a => !['finished', 'idle'].includes(a.playState)).length,
        }; }) };
    }),
  });
  window.__inputEntry = {};
  const observer = new MutationObserver(() => {
    if (!document.querySelector('.draw-cards .card-slot')) return;
    observer.disconnect();
    window.__inputEntry.inserted = snapshot();
    requestAnimationFrame(() => { window.__inputEntry.firstFrame = snapshot(); });
  });
  observer.observe(document.querySelector('#app'), { childList: true, subtree: true });
}

await withBrowserFixture(async browser => {
  let checks = 0;
  const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const ok = (value, label) => { assert.ok(value, label); checks++; };
  const observe = expression => browser.evaluate(expression);
  const frames = () => observe('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const path = async expected => {
    await browser.wait(`location.pathname === ${JSON.stringify(expected)}`, `route ${expected}`);
    await frames();
  };
  const focus = async selector => {
    const state = await observe(`(() => { const e = document.activeElement, r = e.getBoundingClientRect();
      const editable = e.matches('#interpretation') && e.matches('textarea:read-write');
      const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
      const style = getComputedStyle(e);
      // Require room for two text lines (and at least 48px), not a visible sliver.
      const readableHeight = Math.max(48, 2 * (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2)
        + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
        + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth));
      const x = r.x + r.width / 2, y = editable ? (top + bottom) / 2 : r.y + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { usable: e.matches(${JSON.stringify(selector)}) && e.isConnected && !e.disabled && r.width > 0 && r.height > 0
        && r.left >= 0 && r.right <= innerWidth
        && (editable ? bottom - top >= readableHeight : (${verticalBoundsVisible.toString()})(r.top, r.bottom, innerHeight))
        && e.contains(hit), active: e.tagName + '#' + e.id,
        bounds: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height },
        viewport: { width: innerWidth, height: innerHeight }, editable, visibleHeight: Math.max(0, bottom - top),
        readableHeight, hitPoint: { x, y }, hit: hit && hit.tagName + '#' + hit.id }; })()`);
    ok(state.usable, `Connected enabled usable focus: ${selector}; ${JSON.stringify(state)}`);
  };
  const keyboard = async (selector, key = 'Enter', options) => {
    await browser.tabTo(selector, options);
    await focus(selector);
    await browser.press(key);
    await frames();
  };
  const editInterpretation = async mode => {
    await browser.tabTo('#interpretation');
    await focus('#interpretation');
    const text = `Native ${mode} interpretation\nEditable before any reveal.`;
    const before = await observe('document.querySelector("#interpretation").value');
    await browser.replaceText(text);
    await frames();
    equal(await observe('document.querySelector("#interpretation").value'), text, `${mode}: native multiline interpretation editing`);
    ok(before !== text, `${mode}: interpretation value changed`);
    equal(await observe('location.pathname'), '/draw', `${mode}: editing stays on Draw`);
  };
  const header = async destination => {
    if (await observe('document.querySelector("#header-menu-toggle").getClientRects().length > 0')) {
      await keyboard('#header-menu-toggle');
    }
    await keyboard(`[data-header-nav="${destination}"]`);
    await path(destination);
  };
  const fresh = async () => {
    await keyboard('#tile-new');
    await path('/new');
    equal(await observe('document.activeElement === document.querySelector("#question")'), true, 'Real initial question autofocus, before input');
    equal(await observe('document.querySelector("#question").value'), '', 'Fresh question');
    equal(await observe('["deck","count","mode","chosen","draw"].every(id => document.querySelector("#home-step-"+id).classList.contains("step-hidden"))'), true, 'Only initial question step exposed');
    await browser.insertText('Where will native input lead?');
    await browser.wait('!document.querySelector("#home-step-deck").classList.contains("step-hidden")', 'question discloses deck');
    equal(await observe('new URL(document.querySelector(\'[data-deck-id="alpha"] .deck-tile-thumb\').src).pathname'), '/decks/alpha/card-1.png', 'Deck preview uses first face');
    await keyboard('[data-deck-id="alpha"]', 'Space');
    await browser.wait('!document.querySelector("#home-step-count").classList.contains("step-hidden")', 'deck discloses count');
    equal(await observe('location.pathname'), '/new', 'Deck activation does not start');
    await keyboard('[data-count="3"]');
  };
  const mode = async value => {
    await keyboard(`[data-selection-mode="${value}"]`, value === 'choose' ? 'Space' : 'Enter');
    equal(await observe('location.pathname'), '/new', `${value} activation remains in setup`);
    equal(await observe(`document.querySelector('[data-selection-mode="${value}"]').getAttribute('aria-pressed')`), 'true', 'Selected mode exposed');
  };
  const selection = async ids => {
    await browser.wait(`JSON.stringify(Array.from(document.querySelectorAll('.chosen-selection-item'), e => e.dataset.cardId)) === ${JSON.stringify(JSON.stringify(ids))}`, 'exact chosen order');
    equal(await observe(`Array.from(document.querySelectorAll('.chosen-selection-item'), e => ({
      id:e.dataset.cardId, label:e.querySelector('.chosen-selection-name').textContent,
      earlier:e.querySelector('[data-move-offset="-1"]').disabled,
      later:e.querySelector('[data-move-offset="1"]').disabled,
      actions:Array.from(e.querySelectorAll('button'), b => b.textContent)
    }))`), ids.map((id, i) => ({ id, label: `Position ${i + 1}: Alpha Card ${id}`, earlier: i === 0,
      later: i === ids.length - 1, actions: ['Earlier', 'Later', 'Remove'] })), 'Exact positions, actions and disabled boundaries');
    equal(await observe('Array.from(document.querySelectorAll("[data-choose-card-id][aria-pressed=true]"), e => [e.dataset.chooseCardId,e.querySelector(".chosen-card-state").textContent])'),
      [...ids].sort((a,b) => Number(a)-Number(b)).map(id => [id, `Selected position ${ids.indexOf(id)+1}`]), 'Gallery selected positions');
    equal(await observe('document.querySelector("#start-draw").disabled'), ids.length !== 3, 'Exact-count start gate');
  };
  const layout = async narrow => {
    await frames();
    ok(await observe('document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth'), 'No page-wide horizontal scrolling');
    // Check real wrapped text boxes and local control overflow, not an invented
    // universal target-size requirement. Each tapped center is separately hit-tested.
    equal(await observe(`Array.from(document.querySelectorAll('.chosen-selection-name, .chosen-card-name, .chosen-card-state, .chosen-selection-item button, [data-selection-mode], #start-draw, [data-count]')).filter(e => {
      if (!e.getClientRects().length) return false;
      const r=e.getBoundingClientRect(), s=getComputedStyle(e);
      const range=document.createRange(); range.selectNodeContents(e);
      return r.width <= 0 || r.height <= 0 || r.left < 0 || r.right > innerWidth + 0.5
        || e.scrollWidth > e.clientWidth + 1 || s.visibility !== 'visible' || Number(s.opacity) === 0
        || Array.from(range.getClientRects()).some(t => t.left < r.left - 1 || t.right > r.right + 1 || t.top < r.top - 1 || t.bottom > r.bottom + 1);
    }).map(e => e.outerHTML)`), [], 'Readable fitted controls and text');
    if (narrow) ok(await observe('new Set(Array.from(document.querySelectorAll("[data-count]"), e => Math.round(e.getBoundingClientRect().top))).size > 1'), 'Count controls actually wrap');
  };

  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.wait('matchMedia("(prefers-reduced-motion: reduce)").matches', 'reduced preference before FIRST chosen insertion');

  for (const width of [1440, 320, 390]) {
    const touch = width !== 1440;
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: touch });
    await browser.send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: 1 });
    await frames();
    if (await observe('location.pathname !== "/"')) await header('/');
    await fresh();
    await mode('choose');
    await mode('random');
    await mode('choose');
    await browser.tabTo('#chosen-search');
    await browser.insertText('aLpHa cArD 2');
    await browser.wait('document.querySelectorAll("[data-choose-card-id]").length === 1', 'case-insensitive keyboard search');
    equal(await observe('document.querySelector("[data-choose-card-id]").dataset.chooseCardId'), '2', 'Search matches name');
    await browser.tabTo('#chosen-search', { shift: true });
    await browser.replaceText('');
    await browser.wait('document.querySelectorAll("[data-choose-card-id]").length === 8', 'cleared search');
    const action = async (selector, key = 'Enter', expectedFocus = selector) => {
      if (touch) { await browser.tap(selector); await frames(); }
      else { await keyboard(selector, key); await focus(expectedFocus); }
      ok(await observe('document.activeElement.isConnected && !document.activeElement.disabled && document.activeElement !== document.body'), 'Action leaves connected enabled usable control focus');
    };
    for (const id of ['2', '5', '1']) {
      await action(`[data-choose-card-id="${id}"]`, id === '5' ? 'Space' : 'Enter');
      await selection(id === '2' ? ['2'] : id === '5' ? ['2','5'] : ['2','5','1']);
      if (id === '2') {
        await browser.tabTo('#chosen-search', { shift: true });
        await browser.replaceText('aLpHa cArD 5');
        await browser.wait('document.querySelectorAll("[data-choose-card-id]").length === 1', 'filtered gallery after selection');
        await focus('#chosen-search');
        equal(await observe('document.querySelector(".chosen-selection-name").textContent'), 'Position 1: Alpha Card 2', 'Filtering retains independently visible selection');
        await browser.replaceText('');
        await browser.wait('document.querySelectorAll("[data-choose-card-id]").length === 8', 'gallery restored after filtering selection');
      }
    }
    if (!touch) {
      // Reach a disabled boundary through native input, then observe focus before
      // any further traversal can conceal failed restoration after DOM replacement.
      await keyboard('[data-move-chosen-card-id="5"][data-move-offset="-1"]');
      await selection(['5','2','1']);
      await focus('.chosen-selection-item[data-card-id="5"] button');
      await action('[data-move-chosen-card-id="5"][data-move-offset="1"]', 'Space');
      await selection(['2','5','1']);
    }
    await action('[data-move-chosen-card-id="1"][data-move-offset="-1"]');
    await selection(['2','1','5']);
    await action('[data-move-chosen-card-id="2"][data-move-offset="1"]', 'Space');
    await selection(['1','2','5']);
    await action('[data-remove-chosen-card-id="2"]', 'Enter', '[data-remove-chosen-card-id="5"]');
    await selection(['1','5']);
    await action('[data-choose-card-id="2"]', 'Space');
    await selection(['1','5','2']);
    // Backwards native traversal and visible browser focus, including phone metrics.
    await browser.tabTo('[data-move-chosen-card-id="2"][data-move-offset="-1"]', { shift: true });
    await focus('[data-move-chosen-card-id="2"][data-move-offset="-1"]');
    ok(await observe('(() => { const e=document.activeElement,s=getComputedStyle(e); return e.matches(":focus-visible") && s.outlineStyle !== "none" && parseFloat(s.outlineWidth)>0; })()'), 'Native keyboard focus is visibly outlined');
    await layout(touch);
    await selection(['1','5','2']); // DOM order immediately before Start.
    await observe(`(${armEntry.toString()})()`);
    await keyboard('#start-draw');
    await path('/draw');
    await browser.wait('Boolean(window.__inputEntry.firstFrame)', 'first queued draw frame');
    const evidence = await observe('window.__inputEntry');
    for (const [stage, snapshot] of Object.entries(evidence)) {
      equal(snapshot.cards.map(c => c.name), ['Alpha Card 1','Alpha Card 5','Alpha Card 2'], `${width} ${stage}: exact chosen front order after Start`);
      equal(snapshot.interpretation, 'Cards (3):\n- 1. Alpha Card 1\n- 2. Alpha Card 5\n- 3. Alpha Card 2\n', `${stage}: immediate chosen interpretation`);
      equal([snapshot.ready, snapshot.revealAll], [true, false], `${stage}: immediate save, no Reveal All`);
      equal([snapshot.interpretationVisible, snapshot.interpretationEditable, snapshot.saveVisible],
        [true, true, true], `${stage}: chosen interpretation visible/editable and Save visible`);
      for (const card of snapshot.cards) {
        equal([card.revealed,card.entering,card.delay], [true,false,''], `${stage}: face-up, no reduced entrance`);
        equal(card.styles.map(s => [s.animation,s.active]), Array.from({length:4}, () => ['none',0]), `${stage}: no entrance or face animation`);
        for (const style of card.styles.slice(1,3)) equal([style.transform,style.transition], ['none','0s'], `${stage}: no reveal flip`);
        equal([card.styles[0].opacity,card.styles[2].display,card.styles[2].visibility,card.styles[2].opacity,card.styles[3].display], ['1','grid','visible','1','none'], `${stage}: front visible, back hidden`);
      }
    }
    await editInterpretation('chosen');
    ok(await observe(`(() => { const row=document.querySelector('.draw-cards'),r=row.getBoundingClientRect();
      return row.scrollWidth <= row.clientWidth && r.left>=0 && r.right<=innerWidth
        && Array.from(row.querySelectorAll('.card-slot')).every(e => { const c=e.getBoundingClientRect(); return c.left>=r.left-1 && c.right<=r.right+1; }); })()`), 'Draw cards fitted without horizontal scrolling');
    ok(await observe('document.documentElement.scrollWidth <= innerWidth'), 'Draw has no page-wide overflow');
    // Zoom uses the same face-up action, then observable dismissal plus queued frames.
    if (touch) await browser.tap('[data-reveal="1"]');
    else await keyboard('[data-reveal="1"]');
    await browser.wait('Boolean(document.querySelector(".card-zoom-image"))', 'chosen face-up zoom');
    equal(await observe('document.querySelector(".card-zoom-image").alt'), 'Alpha Card 5', 'Zoom exact chosen front');
    await browser.press('Escape');
    await browser.wait('!document.querySelector("#card-viewer-backdrop")', 'zoom dismissed');
    await frames();
    await header('/');
    await keyboard('#tile-browse');
    await path('/browse');
    await header('/history');
    await header('/settings');
    await header('/');
    await fresh();
    await mode('random');
    await observe(`(${armEntry.toString()})()`);
    await keyboard('#start-draw');
    await path('/draw');
    await browser.wait('Boolean(window.__inputEntry.firstFrame)', 'random first queued frame');
    for (const snapshot of Object.values(await observe('window.__inputEntry'))) {
      equal(snapshot.ready, true, 'Random interpretation/save immediately usable');
      equal([snapshot.interpretationVisible, snapshot.interpretationEditable, snapshot.saveVisible],
        [true, true, true], 'Random interpretation visible/editable and Save visible before reveal');
      equal(snapshot.cards.map(c => c.revealed), [false,false,false], 'Random interpretation is not reveal gated');
    }
    await editInterpretation('random');
    equal(await observe('Array.from(document.querySelectorAll(".draw-cards .card-slot"), e => e.classList.contains("revealed"))'),
      [false,false,false], 'Random interpretation editing does not reveal cards');
  }
  // Real same-document session-history traversal, not injected app state or
  // synthetic popstate/input. Reproduce the abandoned Alpha 1 / question A
  // reading, then attempt to return after preparing B / Alpha 2 without Start.
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await browser.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  for (const origin of ['choose', 'random']) {
    for (const complete of [false, true]) {
      await header('/');
      await fresh();
      await browser.tabTo('#question', { shift: true });
      await browser.replaceText('First reading A');
      await keyboard('[data-count="1"]');
      await mode(origin);
      if (origin === 'choose') await keyboard('[data-choose-card-id="1"]');
      await keyboard('#start-draw');
      await path('/draw');
      if (origin === 'random') await keyboard('[data-reveal="0"]');
      await editInterpretation(`${origin} abandoned A`);
      const active = await observe(`({ cards: Array.from(document.querySelectorAll('.draw-cards .card-face-front img'), e => e.alt),
        revealed: Array.from(document.querySelectorAll('.draw-cards .card-slot'), e => e.classList.contains('revealed')),
        interpretation: document.querySelector('#interpretation').value })`);
      if (origin === 'choose') equal(active.cards, ['Alpha Card 1'], 'History repro starts precisely Alpha 1');
      const history = await browser.send('Page.getNavigationHistory');
      const entryId = history.entries[history.currentIndex].id;
      equal(new URL(history.entries[history.currentIndex].url).pathname, '/draw', 'Native history target is current started Draw');
      await header('/');
      // Before abandonment, legitimate nonfresh history returns retain edits and reveals.
      await browser.send('Page.navigateToHistoryEntry', { entryId });
      await path('/draw');
      equal(await observe(`({ cards: Array.from(document.querySelectorAll('.draw-cards .card-face-front img'), e => e.alt),
        revealed: Array.from(document.querySelectorAll('.draw-cards .card-slot'), e => e.classList.contains('revealed')),
        interpretation: document.querySelector('#interpretation').value })`), active, 'Nonfresh native history preserves active runtime');
      await header('/');
      await keyboard('#tile-new');
      await path('/new');
      equal(await observe('document.activeElement === document.querySelector("#question")'), true, 'Abandonment focuses fresh question');
      equal(await observe('document.querySelector("#question").value'), '', 'Abandonment clears question');
      equal(await observe('document.querySelector("[data-selection-mode=random]").getAttribute("aria-pressed")'), 'true', 'Abandonment resets mode');
      await browser.insertText('Second reading B');
      await keyboard('[data-deck-id="alpha"]');
      equal(await observe('document.querySelector("[data-count=\'1\']").getAttribute("aria-pressed")'), 'true', 'Fresh New preserves count');
      await mode('choose');
      equal(await observe('document.querySelector("#chosen-search").value'), '', 'Abandonment clears search');
      equal(await observe('document.querySelectorAll(".chosen-selection-item").length'), 0, 'Abandonment clears selection');
      if (complete) await keyboard('[data-choose-card-id="2"]');
      equal(await observe('document.querySelector("#start-draw").disabled'), !complete, 'Replacement readiness without Start');
      if (complete) equal(await observe('Array.from(document.querySelectorAll(".chosen-selection-item"), e => e.dataset.cardId)'), ['2'], 'Replacement is Alpha 2, not started Alpha 1');
      await browser.send('Page.navigateToHistoryEntry', { entryId });
      await path('/new');
      equal(await observe('document.querySelectorAll(".draw-cards, #interpretation, #save-reading").length'), 0,
        `${origin} abandoned runtime never appears for ${complete ? 'valid' : 'incomplete'} unstarted replacement`);
      equal(await observe('document.querySelector("#question").value'), '', 'Rejected history entry becomes fresh setup');
    }
  }
  console.log(`PASS: focused chosen native-input journey (${checks} assertions; keyboard desktop, 320/390 desktop-Chrome touch emulation; reduced preference before first chosen insertion; chosen/random native history abandonment).`);
});
