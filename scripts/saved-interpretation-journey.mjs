import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-run only; fixture owns server, profile and all stored records.
await withBrowserFixture(async (browser, { origin }) => {
  const original = { id: 'private-edit', createdAt: '2020-01-01T00:00:00.000Z', question: 'Preserve identity', deckId: 'alpha', deckLabel: 'Alpha', cardCount: 1, cards: [{ id: 'c', name: 'C', filename: 'c.jpg', imagePath: '', position: 1 }], interpretation: '雪𝄞\rfirst\r\nsecond\nlast😀' };
  const stored = () => browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings"))[0]');
  await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify([original]))})`);
  await browser.send('Page.navigate', { url: `${origin}/reading/private-edit` });
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'detail');
  await browser.click('#edit-interpretation');
  assert.equal(await browser.evaluate('document.querySelector("#saved-interpretation").value'), original.interpretation.replace(/\r\n?/g, '\n'));
  await browser.click('#save-interpretation');
  assert.deepEqual(await stored(), original);
  await browser.click('#edit-interpretation');
  await browser.send('Input.insertText', { text: 'temporary' });
  assert.equal(await browser.evaluate('document.execCommand("undo")'), true);
  await browser.wait('document.querySelector("#saved-interpretation").value === "雪𝄞\\nfirst\\nsecond\\nlast😀"', 'native undo to original');
  await browser.click('#save-interpretation');
  assert.deepEqual(await stored(), original);
  await browser.click('#edit-interpretation');
  // Native insertion, not a synthetic value replacement: source suffix must survive.
  await browser.evaluate('document.querySelector("#saved-interpretation").setSelectionRange(3,3)');
  await browser.send('Input.insertText', { text: '!' });
  await browser.evaluate(`window.realSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(k,v) { if(k === 'card_reader_readings') throw new DOMException('private quota','QuotaExceededError'); return window.realSetItem.call(this,k,v); }`);
  await browser.click('#save-interpretation');
  assert.deepEqual(await stored(), original);
  assert.equal(await browser.evaluate('document.querySelector("#saved-interpretation").value'), '雪𝄞!\nfirst\nsecond\nlast😀');
  await browser.evaluate('Storage.prototype.setItem = window.realSetItem');
  await browser.click('#save-interpretation');
  const edited = await stored();
  assert.deepEqual(edited, { ...original, interpretation: '雪𝄞!\rfirst\r\nsecond\nlast😀', editTimestamps: edited.editTimestamps });
  assert.equal(edited.editTimestamps.length, 1);
  assert.equal(new Date(edited.editTimestamps[0]).toISOString(), edited.editTimestamps[0]);
  await browser.send('Page.reload');
  await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'reload');
  await browser.click('#edit-interpretation');
  await browser.click('#cancel-interpretation');
  assert.deepEqual(await stored(), edited);
  const roundtrip = await browser.evaluate(`(async () => {
    const {buildReadingPayload, buildArchivePayload} = await import('/app-core.js');
    const {parseReadingImport} = await import('/reading-import.js');
    const reading = JSON.parse(localStorage.getItem('card_reader_readings'))[0];
    return [buildReadingPayload(reading), buildArchivePayload([reading], [reading.id])].map(p => parseReadingImport(p.jsonContent));
  })()`);
  assert.deepEqual(roundtrip, [[edited], [edited]]);
  // Real key events must distinguish the first and second identical LF.
  for (const [position, expected] of [[1, 'A\nB'], [2, 'A\r\nB']]) {
    const fixture = { ...original, interpretation: 'A\r\n\nB' };
    await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify([fixture]))})`);
    await browser.send('Page.reload');
    await browser.wait('Boolean(document.querySelector("#edit-interpretation"))', 'newline fixture');
    await browser.click('#edit-interpretation');
    await browser.evaluate(`document.querySelector('#saved-interpretation').focus(); document.querySelector('#saved-interpretation').setSelectionRange(${position},${position})`);
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
    assert.equal(await browser.evaluate('document.querySelector("#saved-interpretation").value'), 'A\nB');
    await browser.click('#save-interpretation');
    assert.equal((await stored()).interpretation, expected);
  }
  console.log('Saved editing native normalization/no-op/insertion/quota/retry/reload/cancel/export-import/newline deletion passed');
});
