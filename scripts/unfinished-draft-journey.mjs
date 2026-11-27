import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-run only: genuine app/storage/reload path in an owned fixture profile.
await withBrowserFixture(async (browser, { origin }) => {
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1200, deviceScaleFactor: 1, mobile: false });
  await browser.wait('Boolean(navigator.serviceWorker.controller)', 'worker control');
  await browser.click('#tile-new');
  await browser.fill('#question', 'Unfinished question café');
  await browser.click('[data-deck-id="alpha"]');
  await browser.click('[data-count="1"]');
  await browser.click('#start-draw');
  await browser.wait('location.pathname === "/draw"', 'draw');
  await browser.click('#reveal-all');
  await browser.fill('#interpretation', 'Keep my unfinished interpretation');
  await browser.wait('JSON.parse(localStorage.getItem("card_reader_unfinished"))?.interpretationText === "Keep my unfinished interpretation"', 'debounced draft');
  const before = await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_unfinished"))');
  await browser.send('Page.navigate', { url: `${origin}/` });
  await browser.wait('Boolean(document.querySelector("#resume-draft"))', 'explicit Home resume');
  assert.equal(await browser.evaluate('location.pathname'), '/');
  await browser.click('#resume-draft');
  await browser.wait('location.pathname === "/draw"', 'resumed draw');
  assert.equal(await browser.evaluate('document.querySelector("#interpretation").value'), before.interpretationText);
  assert.deepEqual(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_unfinished")).drawnCards'), before.drawnCards);
  await browser.tabTo('#save-reading');
  await browser.press('Enter');
  await browser.wait('location.pathname.startsWith("/reading/")', 'saved reading');
  assert.equal(await browser.evaluate('localStorage.getItem("card_reader_unfinished")'), null);
  await browser.click('[data-header-nav="/"]');
  await browser.click('#tile-practice');
  await browser.fill('#question', 'Abandoned practice edit');
  await browser.click('[data-header-nav="/"]');
  const dialog = new Promise((resolve, reject) => {
    const listener = ({ data }) => {
      if (JSON.parse(data).method !== 'Page.javascriptDialogOpening') return;
      browser.socket.removeEventListener('message', listener);
      browser.send('Page.handleJavaScriptDialog', { accept: true }).then(resolve, reject);
    };
    browser.socket.addEventListener('message', listener);
  });
  await browser.click('#discard-draft');
  await dialog;
  await browser.wait('!document.querySelector("#resume-draft")', 'discarded');
  assert.equal(await browser.evaluate('localStorage.getItem("card_reader_unfinished")'), null);
  console.log('Unfinished draft real-storage/reload/save/discard journey passed');
});
