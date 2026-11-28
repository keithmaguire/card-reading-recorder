import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-run only: real production app, native input, SW, owned decks/storage.
await withBrowserFixture(async (browser, { origin, stopServer }) => {
  const read = expression => browser.evaluate(expression);
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.wait('Boolean(navigator.serviceWorker.controller)', 'worker control');
  await browser.click('#tile-new');
  await browser.fill('#question', 'Copy names café 雪');
  await browser.click('[data-deck-id="alpha"]');
  await browser.click('[data-count="3"]');
  await browser.click('#start-draw');
  await browser.wait('Boolean(document.querySelector("#copy-card-names"))', 'Draw copy action');
  assert.equal(await read('document.querySelector("#copy-card-names").textContent'), 'Copy card names to interpretation');
  await browser.click('[data-reveal="0"]');
  const initial = await read('document.querySelector("#interpretation").value');
  assert.equal(initial.includes('- 1. Alpha Card '), true);
  const body = '\nNotes 雪𝄞😀\nCards (3):\n- 1. authored\n';
  await browser.click('#interpretation');
  await browser.evaluate('document.querySelector("#interpretation").setSelectionRange(1e6,1e6)');
  await browser.insertText(body);
  // Open the first card, navigate to the next face-down card, reveal in viewer.
  await browser.click('[data-reveal="0"]');
  // Initial viewer focus is the scrollable identity region, where arrow keys
  // intentionally do not navigate cards. Swipe the actual image instead.
  const image = await read('(() => { const r = document.querySelector(".card-zoom-image").getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()');
  await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x:image.x+60, y:image.y, button:'left', clickCount:1 });
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x:image.x-60, y:image.y, buttons:1 });
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x:image.x-60, y:image.y, button:'left', clickCount:1 });
  await browser.wait('Boolean(document.querySelector("#card-viewer-flip"))', 'next face-down viewer card');
  await browser.click('#card-viewer-flip');
  await browser.press('Escape');
  assert.equal(await read('document.querySelector("#interpretation").value'), initial + body);
  await browser.tabTo('#copy-card-names');
  await browser.press('Enter');
  const partial = await read('document.querySelector("#interpretation").value');
  assert.equal(partial.endsWith(body), true);
  assert.equal(partial.includes('- 2. Alpha Card '), true);
  assert.equal(partial.includes('- 3. [Face down]'), true);
  assert.equal(await read('document.activeElement.id'), 'interpretation');
  await browser.click('#reveal-all');
  await browser.click('#copy-card-names');
  const complete = await read('document.querySelector("#interpretation").value');
  assert.equal(complete.endsWith(body), true);
  assert.equal(complete.includes('[Face down]'), false);
  for (let i = 0; i < 2; i++) await browser.click('#copy-card-names');
  assert.equal(await read('document.querySelector("#interpretation").value'), complete);
  await browser.wait('JSON.parse(localStorage.getItem("card_reader_unfinished"))?.interpretationText === document.querySelector("#interpretation").value', 'copy autosave');
  // Boundary regressions use real storage/reload, native textarea normalization,
  // actual Copy bindings and the debounced autosave (never call Copy helpers).
  for (const fallback of [true, false]) {
    const boundaryBody = '\r\n雪𝄞\rCards (3):\nkeep\r\n'.padEnd(fallback ? 100000 : 100000 - initial.length, 'x');
    await browser.evaluate(`(() => {
      const d = JSON.parse(localStorage.getItem('card_reader_unfinished'));
      d.revealed = { 0: true };
      d.interpretationDirty = true;
      d.cardNamesPrefix = ${JSON.stringify(fallback ? null : initial)};
      d.interpretationText = ${JSON.stringify(fallback ? boundaryBody : initial + boundaryBody)};
      localStorage.setItem('card_reader_unfinished', JSON.stringify(d));
    })()`);
    await browser.send('Page.navigate', { url: origin + '/' });
    await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'boundary draft recovery');
    await browser.click('#resume-draft');
    await browser.click('#reveal-all');
    await browser.click('#copy-card-names');
    const expected = complete.slice(0, -body.length) + boundaryBody;
    assert.ok(expected.length > 100000, 'managed prefix grows beyond old total cap');
    await browser.wait(`JSON.parse(localStorage.getItem('card_reader_unfinished'))?.interpretationText === ${JSON.stringify(expected)}`, 'boundary copy autosave preserves source bytes');
    await browser.send('Page.navigate', { url: origin + '/' });
    await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'copied boundary draft remains recoverable');
    await browser.click('#resume-draft');
    await browser.click('#copy-card-names');
    assert.equal(await read('document.querySelector("#interpretation").value'), expected.replace(/\r\n?/g, '\n'));
    await browser.wait(`JSON.parse(localStorage.getItem('card_reader_unfinished'))?.interpretationText === ${JSON.stringify(expected)}`, 'repeated boundary copy preserves source bytes');
  }
  // Lost provenance must not make the full 100k body unrecoverable. Use native
  // header input, real debounced autosave, reload and conservative fallback.
  const beforeHeaderEdit = await read('JSON.parse(localStorage.getItem("card_reader_unfinished")).interpretationText');
  await browser.click('#interpretation');
  await browser.evaluate('document.querySelector("#interpretation").setSelectionRange(0,0)');
  await browser.insertText('Edited ');
  const edited = 'Edited ' + beforeHeaderEdit;
  await browser.wait(`JSON.parse(localStorage.getItem('card_reader_unfinished'))?.interpretationText === ${JSON.stringify(edited)} && JSON.parse(localStorage.getItem('card_reader_unfinished')).cardNamesPrefix === null`, 'manual header edit autosaves exact source without authority');
  await browser.send('Page.navigate', { url: origin + '/' });
  await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'edited 100k draft recovery');
  await browser.click('#resume-draft');
  assert.equal(await read('document.querySelector("#interpretation").value'), edited.replace(/\r\n?/g, '\n'));
  await browser.click('#copy-card-names');
  assert.match(await read('document.querySelector("#copy-card-names-feedback").textContent'), /all existing text was kept/);
  const fallbackEdited = complete.slice(0, -body.length) + edited;
  await browser.wait(`JSON.parse(localStorage.getItem('card_reader_unfinished'))?.interpretationText === ${JSON.stringify(fallbackEdited)}`, 'fallback retains all edited source');
  await browser.send('Page.navigate', { url: origin + '/' });
  await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'fallback reload');
  await browser.click('#resume-draft');
  await browser.click('#copy-card-names');
  assert.equal(await read('document.querySelector("#interpretation").value'), fallbackEdited.replace(/\r\n?/g, '\n'));
  // Legacy recovery with mixed source breaks exercises native normalization too.
  const raw = complete.slice(0, -body.length) + '\r\nUnicode 雪𝄞\rCards (9):\nkeep\r\n';
  await browser.evaluate(`(() => { const d = JSON.parse(localStorage.getItem('card_reader_unfinished')); delete d.cardNamesPrefix; d.interpretationText = ${JSON.stringify(raw)}; localStorage.setItem('card_reader_unfinished', JSON.stringify(d)); })()`);
  await stopServer();
  await browser.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await browser.send('Page.navigate', { url: origin + '/' });
  await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'offline explicit recovery');
  await browser.click('#resume-draft');
  await browser.click('#copy-card-names');
  await browser.wait(`JSON.parse(localStorage.getItem('card_reader_unfinished'))?.interpretationText === ${JSON.stringify(raw)}`, 'legacy prefix/body preserved byte-for-byte');
  await browser.click('#save-reading');
  await browser.wait('location.pathname.startsWith("/reading/")', 'offline save');
  assert.equal(await read('Boolean(document.querySelector("#copy-card-names"))'), false);
  assert.equal(await read('JSON.parse(localStorage.getItem("card_reader_readings"))[0].interpretation'), raw);
  assert.equal(await read('Object.hasOwn(JSON.parse(localStorage.getItem("card_reader_readings"))[0], "cardNamesPrefix")'), false);
  await browser.click('[data-header-nav="/"]');
  await browser.click('#tile-new');
  await browser.fill('#question', 'Chosen offline');
  await browser.click('[data-deck-id="alpha"]');
  await browser.click('[data-count="2"]');
  await browser.click('[data-selection-mode="choose"]');
  await browser.click('[data-choose-card-id="3"]');
  await browser.click('[data-choose-card-id="1"]');
  await browser.click('#start-draw');
  await browser.wait('Boolean(document.querySelector("#copy-card-names"))', 'chosen offline Draw');
  await browser.fill('#interpretation', 'Manually removed list 😀');
  await browser.click('#copy-card-names');
  const fallback = 'Cards (2):\n- 1. Alpha Card 3\n- 2. Alpha Card 1\nManually removed list 😀';
  assert.equal(await read('document.querySelector("#interpretation").value'), fallback);
  assert.match(await read('document.querySelector("#copy-card-names-feedback").textContent'), /all existing text was kept/);
  await browser.tabTo('#copy-card-names');
  await browser.press('Space');
  assert.equal(await read('document.querySelector("#interpretation").value'), fallback);
  console.log('Draft copy names native/reveal/viewer/repeat/legacy-reload/offline/chosen journey passed');
});
