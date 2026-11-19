import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Read-only instrumentation, installed before native input/navigation. No animation
// is started, finished, cancelled or slowed by the probe. Endpoint keyframes plus
// native transition events prove interpolation even if no intermediate rAF runs.
function armMotionProbe(selector) {
  const state = { samples: [], events: [], inserted: null, firstFrame: null };
  const active = (element) => element.getAnimations().filter(a => a.playState !== 'finished' && a.playState !== 'idle');
  const style = (element) => {
    const s = getComputedStyle(element);
    return { transform: s.transform, transformStyle: s.transformStyle, opacity: s.opacity,
      display: s.display, visibility: s.visibility, backface: s.backfaceVisibility,
      duration: s.transitionDuration, property: s.transitionProperty, animation: s.animationName,
      animations: active(element).map(a => ({ property: a.transitionProperty ?? null,
        duration: a.effect.getTiming().duration,
        frames: a.effect.getKeyframes().map(f => ({ opacity: f.opacity, transform: f.transform })) })) };
  };
  const matrix = value => new DOMMatrixReadOnly(value === 'none' ? undefined : value);
  const snapshot = () => ({ reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    interpretation: document.querySelector('#interpretation')?.value,
    revealAll: Boolean(document.querySelector('#reveal-all')),
    saveReady: Boolean(document.querySelector('#save-reading')) && !document.querySelector('#save-reading').disabled,
    cards: Array.from(document.querySelectorAll(selector), (slot, index) => {
      const inner = slot.querySelector('.card-inner');
      const front = slot.querySelector('.card-face-front');
      const back = slot.querySelector('.card-face-back');
      const i = style(inner), f = style(front), b = style(back);
      return { index, revealed: slot.classList.contains('revealed'), entering: slot.classList.contains('entering'),
        delay: slot.style.animationDelay, slot: style(slot), inner: i, front: f, back: b,
        // The composed face normal, not an identity-transform assumption about
        // the slot/ancestors (a finished entrance may retain a static transform).
        frontFacing: matrix(i.transform).multiply(matrix(f.transform)).m33,
        backFacing: matrix(i.transform).multiply(matrix(b.transform)).m33 };
    }) });
  const sample = () => {
    const value = snapshot();
    if (value.cards.length) {
      state.samples.push(value);
      if (!state.inserted) {
        state.inserted = value;
        requestAnimationFrame(() => { if (!stopped) state.firstFrame = snapshot(); });
      }
    }
  };
  let stopped = false;
  const observer = new MutationObserver(sample);
  observer.observe(document.querySelector('#app'), { childList: true, subtree: true, attributes: true });
  const event = e => {
    const slot = e.target.closest(selector);
    if (!slot) return;
    const part = ['inner', 'front', 'back'].find(name => e.target === slot.querySelector(`.card-${name === 'inner' ? 'inner' : `face-${name}`}`));
    if (!part) return;
    state.events.push({ type: e.type, index: Array.from(document.querySelectorAll(selector)).indexOf(slot),
      part, property: e.propertyName, elapsed: e.elapsedTime });
    sample();
  };
  const types = ['transitionrun', 'transitionend', 'transitioncancel'];
  for (const type of types) document.addEventListener(type, event, true);
  let frame;
  const tick = () => { sample(); if (!stopped) frame = requestAnimationFrame(tick); };
  sample();
  frame = requestAnimationFrame(tick);
  window.__motionProbe = { state, stop() {
    sample(); stopped = true; observer.disconnect(); cancelAnimationFrame(frame);
    for (const type of types) document.removeEventListener(type, event, true);
    return state;
  } };
}

await withBrowserFixture(async (browser, { decks }) => {
  let checks = 0;
  const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
  const ok = (value, label) => { assert.ok(value, label); checks++; };
  const observe = expression => browser.evaluate(expression);
  const click = selector => browser.click(selector);
  const arm = selector => observe(`(${armMotionProbe.toString()})(${JSON.stringify(selector)})`);
  const stop = () => observe('window.__motionProbe.stop()');
  const frames = () => observe('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const settle = selector => browser.wait(`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).every(e => e.getAnimations({subtree:true}).every(a => a.playState === 'finished' || a.playState === 'idle'))`, `settled ${selector}`);
  const preference = async reduced => {
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    await browser.wait(`matchMedia('(prefers-reduced-motion: reduce)').matches === ${reduced}`, 'motion preference');
    await frames();
  };
  const nav = async path => {
    if (await observe('document.querySelector("#header-menu-toggle").getClientRects().length > 0')) await click('#header-menu-toggle');
    const headerPath = path === '/new' || path === '/browse' ? '/' : path;
    await click(`[data-header-nav="${headerPath}"]`);
    await browser.wait(`location.pathname === ${JSON.stringify(headerPath)}`, `header navigation to ${headerPath}`);
    if (path === '/new') await click('#tile-new');
    if (path === '/browse') await click('#tile-browse');
    await browser.wait(`location.pathname === ${JSON.stringify(path)}`, `navigation to ${path}`);
  };
  const setup = async chosen => {
    await nav('/new');
    await browser.fill('#question', 'Native motion boundary journey');
    await click('[data-deck-id="alpha"]');
    await click('[data-count="3"]');
    if (chosen) {
      await click('[data-selection-mode="choose"]');
      for (const id of ['1', '5', '2']) await click(`[data-choose-card-id="${id}"]`);
    }
  };
  const finishEntry = async selector => {
    await browser.wait('Boolean(window.__motionProbe.state.firstFrame)', 'first inserted render opportunity');
    await settle(selector);
    return stop();
  };
  const noFaceAnimation = (card, label) => {
    for (const part of ['inner', 'front', 'back']) {
      equal(card[part].animations, [], `${label}: no active ${part} animation`);
      equal(card[part].animation, 'none', `${label}: no ${part} CSS animation`);
    }
  };
  const noEntrance = (card, label) => {
    equal(card.entering, false, `${label}: no entrance class`);
    equal(card.delay, '', `${label}: no stagger delay`);
    equal(card.slot.animation, 'none', `${label}: no entrance animation`);
    equal(card.slot.animations, [], `${label}: no active slot animation`);
    equal(card.slot.opacity, '1', `${label}: visible slot immediately`);
  };
  const chosenStatic = (card, label) => {
    equal(card.revealed, true, `${label}: chosen revealed on insertion`);
    noFaceAnimation(card, label);
    for (const part of ['inner', 'front']) {
      equal(card[part].transform, 'none', `${label}: static ${part}`);
      equal(card[part].duration, '0s', `${label}: zero ${part} transition`);
    }
    equal([card.front.display, card.front.visibility, card.front.opacity, card.back.display],
      ['grid', 'visible', '1', 'none'], `${label}: visible front and hidden back`);
  };
  const concealed = (card, reduced, label) => {
    equal(card.revealed, false, `${label}: still face-down`);
    noFaceAnimation(card, label);
    if (reduced) {
      equal([card.front.opacity, card.back.opacity], ['0', '1'], `${label}: opposing concealed opacity`);
      for (const part of ['inner', 'front', 'back']) {
        equal([card[part].transform, card[part].transformStyle, card[part].duration], ['none', 'flat', '0s'], `${label}: flat static ${part}`);
      }
    } else {
      equal(card.inner.transformStyle, 'preserve-3d', `${label}: 3D inner`);
      equal([card.front.opacity, card.back.opacity], ['1', '1'], `${label}: normal faces opaque`);
      equal([card.front.backface, card.back.backface], ['hidden', 'hidden'], `${label}: hidden reverse surfaces`);
      ok(card.frontFacing < -0.99 && card.backFacing > 0.99, `${label}: only back faces viewer`);
    }
  };
  const zoom = async (selector, expectedCard) => {
    await click(selector);
    await browser.wait('Boolean(document.querySelector(".card-zoom-image"))', 'native zoom');
    equal(await observe('document.querySelector(".card-zoom-image").alt'), expectedCard.name, 'Correct zoom front');
    equal(await observe('Boolean(document.querySelector("#card-viewer-flip"))'), false, 'Face-up zoom has no flip control');
    ok(await observe('(async () => { const img = document.querySelector(".card-zoom-image"); await img.decode(); return img.complete && img.naturalWidth > 0; })()'), 'Zoom image decodes');
    equal(await observe('new URL(document.querySelector(".card-zoom-image").currentSrc).pathname'), expectedCard.imagePath, 'Exact zoom resource');
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 5, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 5, button: 'left', clickCount: 1 });
    await browser.wait('!document.querySelector("#card-viewer-backdrop")', 'zoom dismissal');
    await frames();
  };
  const staticFronts = async (selector, action, label) => {
    await arm(selector);
    await action();
    const evidence = await finishEntry(selector);
    ok(evidence.inserted.cards.length > 0 && evidence.firstFrame.cards.length > 0, `${label}: insertion and first-frame proof`);
    for (const sample of evidence.samples.concat(evidence.firstFrame)) for (const card of sample.cards) {
      equal(card.revealed, true, `${label}: front on entry`);
      noFaceAnimation(card, label);
      equal(card.entering, false, `${label}: no entrance replay`);
      equal(card.front.opacity, '1', `${label}: opaque front`);
      equal(card.front.backface, 'hidden', `${label}: reverse surface hidden`);
      ok(card.frontFacing > 0.99 && card.backFacing < -0.99, `${label}: static front faces viewer`);
    }
    equal(evidence.events, [], `${label}: no face transition events`);
  };

  for (const reduced of [false, true]) {
    const label = reduced ? 'reduced' : 'normal';
    await preference(reduced); // CDP preference precedes real setup input.
    await setup(true);
    await arm('.draw-cards--chosen .card-slot');
    await click('#start-draw');
    const chosen = await finishEntry('.draw-cards--chosen .card-slot');
    equal(chosen.inserted.cards.length, 3, `${label}: three chosen cards inserted`);
    equal(chosen.firstFrame.cards.length, 3, `${label}: three chosen cards at first frame`);
    for (const sample of chosen.samples.concat(chosen.firstFrame)) {
      equal(sample.interpretation, 'Cards (3):\n- 1. Alpha Card 1\n- 2. Alpha Card 5\n- 3. Alpha Card 2\n', `${label}: interpretation ready from insertion`);
      equal([sample.revealAll, sample.saveReady], [false, true], `${label}: chosen actions ready from insertion`);
      for (const card of sample.cards) {
        chosenStatic(card, `${label} chosen`);
        if (reduced) noEntrance(card, 'reduced chosen entry');
      }
    }
    equal(chosen.events, [], `${label}: no chosen face transition events`);
    equal(await observe('Boolean(document.querySelector("#reveal-all"))'), false, `${label}: chosen has no Reveal All`);
    equal(await observe('document.querySelector("#interpretation").value'), 'Cards (3):\n- 1. Alpha Card 1\n- 2. Alpha Card 5\n- 3. Alpha Card 2\n', `${label}: chosen interpretation ready`);
    equal(await observe('document.querySelector("#save-reading").disabled'), false, `${label}: save ready`);
    await zoom('[data-reveal="1"]', decks[0].cards[4]);
    await arm('.draw-cards--chosen .card-slot'); // Reacquire after preserving zoom rerenders.
    await frames();
    const afterZoom = await stop();
    for (const sample of afterZoom.samples) for (const card of sample.cards) {
      chosenStatic(card, `${label} chosen after zoom`);
      noEntrance(card, `${label} chosen zoom does not replay entrance`);
    }
    await staticFronts('[data-reading-card]', () => click('#save-reading'), `${label} saved`);
    await zoom('[data-reading-card="1"]', decks[0].cards[4]);
    await nav('/browse');
    if (await observe('Boolean(document.querySelector("#browse-change-deck"))')) await click('#browse-change-deck');
    await staticFronts('[data-browse-card]', () => click('[data-browse-deck="alpha"]'), `${label} browse`);
    await zoom('[data-browse-card="0"]', decks[0].cards[0]);

    await setup(false);
    await arm('.draw-cards .card-slot');
    await click('#start-draw');
    const random = await finishEntry('.draw-cards .card-slot');
    equal(random.inserted.cards.length, 3, `${label}: three Random cards inserted`);
    for (const sample of random.samples.concat(random.firstFrame)) for (const card of sample.cards) {
      concealed(card, reduced, `${label} Random entry`);
      if (reduced) noEntrance(card, 'reduced Random entry');
    }
    // Observe both preference boundaries while all three remain face-down.
    await arm('.draw-cards .card-slot');
    await preference(!reduced);
    await preference(reduced);
    const boundary = await stop();
    ok(boundary.samples.some(s => s.reduced) && boundary.samples.some(s => !s.reduced), `${label}: both sides of preference boundary sampled`);
    for (const sample of boundary.samples) for (const card of sample.cards) concealed(card, sample.reduced, `${label} preference boundary`);

    // Finish each observation before zoom: opening the viewer replaces draw DOM.
    for (const [target, indexes] of [['[data-reveal="0"]', [0]], ['#reveal-all', [1, 2]]]) {
      await settle('.draw-cards .card-slot');
      await arm('.draw-cards .card-slot');
      const before = await observe('window.__motionProbe.state.inserted');
      for (const index of indexes) concealed(before.cards[index], reduced, `${label} pre-reveal ${index}`);
      await click(target);
      const property = reduced ? 'opacity' : 'transform';
      const duration = reduced ? 180 : 420;
      const parts = reduced ? ['front', 'back'] : ['inner'];
      await browser.wait(`(() => { const s = window.__motionProbe.state; return ${JSON.stringify(indexes)}.every(index => ${JSON.stringify(parts)}.every(part => s.events.some(e => e.index === index && e.part === part && e.property === '${property}' && e.type === 'transitionend'))); })()`, `${label} ${target} native transition ends`);
      await settle('.draw-cards .card-slot');
      const evidence = await stop();
      equal(evidence.events.filter(e => e.type === 'transitioncancel'), [], `${label}: reveal not cancelled`);
      ok(evidence.events.every(e => indexes.includes(e.index) && parts.includes(e.part) && e.property === property), `${label}: only expected faces/properties transition`);
      for (const sample of evidence.samples) for (const card of sample.cards) {
        if (reduced) {
          equal(card.inner.animations, [], 'Reduced reveal never animates inner');
          for (const part of ['inner', 'front', 'back']) {
            equal([card[part].transform, card[part].transformStyle], ['none', 'flat'], `Reduced reveal remains flat: ${part}`);
            ok(card[part].animations.every(a => a.property === 'opacity'), 'Reduced reveal animates opacity only');
          }
        } else {
          equal(card.inner.transformStyle, 'preserve-3d', 'Normal reveal retains 3D presentation');
          equal([card.front.backface, card.back.backface], ['hidden', 'hidden'], 'Normal reveal hides reverse surfaces throughout');
        }
      }
      for (const index of indexes) for (const part of parts) {
        const events = evidence.events.filter(e => e.index === index && e.part === part);
        equal(events.map(e => [e.type, e.property]), [['transitionrun', property], ['transitionend', property]], `${label} ${index} ${part}: actual property events`);
        equal(events[1].elapsed, duration / 1000, `${label} ${index} ${part}: native duration`);
        const animations = evidence.samples.flatMap(s => s.cards[index][part].animations);
        const animation = animations.find(a => a.property === property && a.duration === duration);
        ok(animation, `${label} ${index} ${part}: live native animation and duration observed`);
        if (reduced) {
          const from = part === 'front' ? '0' : '1', to = part === 'front' ? '1' : '0';
          equal([animation.frames[0].opacity, animation.frames.at(-1).opacity], [from, to], `${label} ${index} ${part}: opposing actual opacity endpoints`);
        } else {
          ok(animation.frames[0].transform !== animation.frames.at(-1).transform, `${label} ${index}: actual transform endpoints differ`);
        }
      }
      const final = evidence.samples.at(-1);
      for (const card of final.cards) {
        if (!card.revealed) { concealed(card, reduced, `${label} remaining concealed`); continue; }
        noFaceAnimation(card, `${label} settled reveal`);
        if (reduced) {
          equal([card.front.opacity, card.back.opacity], ['1', '0'], 'Reduced settled front/back');
          for (const part of ['inner', 'front', 'back']) equal([card[part].transform, card[part].transformStyle], ['none', 'flat'], `Reduced settled ${part} has no 3D`);
          for (const part of ['front', 'back']) equal([card[part].property, card[part].duration], ['opacity', '0.18s'], 'Reduced computed transition contract');
        } else {
          equal([card.inner.property, card.inner.duration, card.inner.transformStyle], ['transform', '0.42s', 'preserve-3d'], 'Normal computed 3D transition contract');
          equal([card.front.backface, card.back.backface], ['hidden', 'hidden'], 'Normal hidden reverse surfaces');
          ok(card.frontFacing > 0.99 && card.backFacing < -0.99, 'Normal settled front faces viewer');
        }
      }
      const index = indexes.at(-1);
      const name = await observe(`document.querySelector('[data-reveal="${index}"] .card-face-front img').alt`);
      await zoom(`[data-reveal="${index}"]`, decks[0].cards.find(card => card.name === name));
      // The next arm queries current nodes, never the detached pre-zoom faces.
    }
    equal(await observe('document.querySelectorAll("[data-reveal].revealed").length'), 3, `${label}: all revealed`);
    equal(await observe('document.querySelector("#reveal-all")?.hidden ?? true'), true, `${label}: Reveal All finished`);
  }
  console.log(`PASS: optional native motion journey (${checks} assertions; both preferences, individual/Reveal All property/duration/keyframe/end evidence, chosen first frame, preference boundaries, static browse/saved, decoded zoom).`);
});
