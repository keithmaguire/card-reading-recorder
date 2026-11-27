import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-run only. The harness owns its private server, browser and storage.
await withBrowserFixture(async browser => {
  await browser.wait('Boolean(navigator.serviceWorker.controller)', 'worker control');
  await browser.click('[data-header-nav="/settings"]');
  const reading = { id: 'import-private', createdAt: '2026-01-01T00:00:00Z', question: '<img src=x onerror="window.importXss=true">雪\r\n🦊', deckId: 'unavailable', deckLabel: 'Missing deck', cardCount: 1, cards: [{ id: 'c', name: 'Card', filename: 'c.jpg', imagePath: '/missing/c.jpg', position: 1 }], interpretation: 'Full\rtext' };
  const select = async value => {
    await browser.evaluate(`(() => {
      const file = new File([${JSON.stringify(JSON.stringify(value))}], 'legacy.json', {type:'application/json'});
      const transfer = new DataTransfer(); transfer.items.add(file);
      const input = document.querySelector('#import-readings'); input.files = transfer.files;
      input.dispatchEvent(new Event('change', {bubbles:true}));
    })()`);
    await browser.wait('Boolean(document.querySelector("#confirm-import"))', 'validated preview');
  };
  const draft = await browser.evaluate('localStorage.getItem("card_reader_unfinished")');
  await select({ version: '1.0', reading });
  assert.equal(await browser.evaluate('Boolean(window.importXss || document.querySelector("#import-preview img"))'), false);
  await browser.click('#cancel-import');
  assert.equal(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings") || "[]").length'), 0);
  await select({ version: '1.0', readings: [reading, reading, { ...reading, id: 'conflict', question: 'A' }, { ...reading, id: 'conflict', question: 'B' }] });
  await browser.click('#confirm-import');
  assert.deepEqual(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings"))'), [reading]);
  assert.equal(await browser.evaluate('localStorage.getItem("card_reader_unfinished")'), draft);
  await browser.send('Page.reload');
  await browser.wait('Boolean(document.querySelector("#import-readings"))', 'Settings reload');
  await select({ version: '1.0', reading });
  assert.match(await browser.evaluate('document.querySelector("#import-preview").textContent'), /0 to add; 1 identical/);
  await browser.click('#confirm-import');
  assert.deepEqual(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings"))'), [reading]);
  console.log('Legacy import cancel/escape/dedup/conflict/storage/reload journey passed');
});
