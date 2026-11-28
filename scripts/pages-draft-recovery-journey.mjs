import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-run only. Actual Pages artifact, owned decks/profile/storage, native UI
// actions. evaluate observes DOM/storage only: no app globals or injected drafts.
for (const mode of ['random', 'choose']) {
  await withBrowserFixture(async (browser, { origin, base }) => {
    const read = expression => browser.evaluate(expression);
    const stored = 'JSON.parse(localStorage.getItem("card_reader_unfinished"))';
    const faceState = `Array.from(document.querySelectorAll('[data-reveal]'), el => ({
      index: el.getAttribute('data-reveal'), revealed: el.classList.contains('revealed'),
      name: el.querySelector('.card-face-front .card-slot-name').textContent,
      image: el.querySelector('.card-face-front img').getAttribute('src')
    }))`;
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await browser.wait('Boolean(navigator.serviceWorker.controller)', 'Pages worker control');
    await browser.click('#tile-new');
    await browser.fill('#question', `Pages ${mode} café 雪`);
    await browser.click('[data-deck-id="alpha"]');
    await browser.click('[data-count="3"]');
    if (mode === 'choose') {
      await browser.click('[data-selection-mode="choose"]');
      for (const id of ['3', '1', '5']) await browser.click(`[data-choose-card-id="${id}"]`);
    }
    await browser.click('#start-draw');
    await browser.wait('Boolean(document.querySelector("#copy-card-names"))', 'Pages Draw');
    assert.equal(await read('location.hash'), '#/draw');
    if (mode === 'random') await browser.click('[data-reveal="0"]');
    const body = '\nAuthored Pages notes 雪𝄞😀\nCards (3):\n- 1. not a managed list\n';
    await browser.click('#interpretation');
    // Ctrl+End appends through native textarea input without DOM mutation.
    for (const type of ['keyDown', 'keyUp']) {
      await browser.send('Input.dispatchKeyEvent', { type, key: 'End', code: 'End', modifiers: 2, windowsVirtualKeyCode: 35 });
    }
    await browser.insertText(body);
    await browser.click('#copy-card-names');
    await browser.wait(`${stored}?.interpretationText === document.querySelector('#interpretation').value && ${stored}?.cardNamesPrefix !== null`, 'Pages notes/copy autosave');
    const before = await read(stored);
    const faces = await read(faceState);
    assert.equal(before.selectionMode, mode);
    assert.ok(before.interpretationText.endsWith(body));
    assert.equal(before.interpretationText, before.cardNamesPrefix + body);
    assert.ok(before.drawnCards.every(card => card.imagePath.startsWith(base + 'decks/alpha/')));
    assert.deepEqual(faces.map(face => face.name), before.drawnCards.map(card => card.name));
    assert.deepEqual(faces.map(face => face.image), before.drawnCards.map(card => card.imagePath));
    assert.deepEqual(faces.map(face => face.revealed), mode === 'choose' ? [true, true, true] : [true, false, false]);
    if (mode === 'choose') assert.deepEqual(before.drawnCards.map(card => card.id), ['3', '1', '5']);
    const documentEpoch = await read('performance.timeOrigin');
    await browser.send('Page.navigate', { url: origin + base });
    await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'fresh Pages bootstrap offers Resume');
    assert.notEqual(await read('performance.timeOrigin'), documentEpoch, 'a fresh document loaded');
    assert.equal(await read('location.pathname'), base);
    assert.equal(await read('location.hash'), '');
    assert.equal(await read('Boolean(document.querySelector("#interpretation"))'), false, 'no hidden auto-restore');
    assert.deepEqual(await read(stored), before, 'bootstrap does not mutate stored draft');
    await browser.click('#resume-draft');
    await browser.wait('Boolean(document.querySelector("#copy-card-names"))', 'resumed Pages Draw');
    assert.equal(await read('location.hash'), '#/draw');
    assert.equal(await read('document.querySelector("#interpretation").value'), before.interpretationText);
    assert.deepEqual(await read(faceState), faces, 'same cards, order and reveals after bootstrap Resume');
    await browser.click('#copy-card-names');
    assert.equal(await read('document.querySelector("#interpretation").value'), before.interpretationText, 'recovered copy provenance replaces instead of duplicating');
    await browser.wait(`${stored}?.interpretationText === ${JSON.stringify(before.interpretationText)}`, 'resumed copy autosave');
    assert.deepEqual(await read(stored), before);
    if (mode === 'random') {
      await browser.click('#reveal-all');
      await browser.click('#copy-card-names');
      const complete = await read('document.querySelector("#interpretation").value');
      assert.ok(complete.endsWith(body));
      assert.equal(complete.includes('[Face down]'), false);
      for (const card of before.drawnCards) assert.ok(complete.includes(`- ${card.position}. ${card.name}`));
      await browser.click('#copy-card-names');
      assert.equal(await read('document.querySelector("#interpretation").value'), complete);
    }
    console.log(`Pages ${mode} real-controls/autosave/fresh-bootstrap/Resume/provenance journey passed`);
  }, { pages: true });
}
