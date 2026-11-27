import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-only browser check, using owned fixtures. Does not claim native AT certification.
await withBrowserFixture(async (browser, { origin, decks }) => {
  const deck = decks[0];
  const reading = { id: 'dialog-fixture', createdAt: '2026-11-21T12:00:00Z',
    question: 'Dialog fixture', deckId: deck.id, deckLabel: deck.label,
    cards: [{ ...deck.cards[0], position: 1 }], cardCount: 1, interpretation: '' };
  await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify([reading]))})`);
  await browser.send('Page.navigate', { url: `${origin}/reading/dialog-fixture` });
  await browser.wait('Boolean(document.querySelector("#share-reading"))', 'fixture reading');
  await browser.click('#share-reading');
  const evaluate = expression => browser.evaluate(expression);
  assert.equal(await evaluate('document.activeElement.dataset.share'), 'close');
  assert.equal(await evaluate('document.querySelector(".share-modal").getAttribute("aria-modal")'), 'true');
  await browser.press('Tab', { shift: true });
  assert.equal(await evaluate('document.activeElement.matches("[data-email-link]")'), true);
  await browser.press('Tab');
  assert.equal(await evaluate('document.activeElement.dataset.share'), 'close');
  await browser.press('Escape');
  assert.equal(await evaluate('document.activeElement.id'), 'share-reading');
  await browser.click('#share-reading');
  await browser.click('[data-preview-mode="save-html"]');
  await browser.wait('Boolean(document.querySelector(".share-html-preview"))', 'HTML visual preview');
  assert.deepEqual(await evaluate(`(() => {
    const frame = document.querySelector('.share-html-preview');
    return [frame.inert, frame.tabIndex, frame.getAttribute('aria-hidden'), frame.getAttribute('sandbox')];
  })()`), [true, -1, 'true', '']);
  // Traverse a complete native Tab cycle, not a synthetic focus approximation.
  await evaluate('document.querySelector("[data-share=close]").focus()');
  let wrapped = false;
  for (let step = 0; step < 30; step++) {
    await browser.press('Tab');
    assert.equal(await evaluate('document.activeElement.tagName === "IFRAME"'), false);
    assert.equal(await evaluate('document.querySelector(".share-modal").contains(document.activeElement)'), true);
    if (await evaluate('document.activeElement.matches("[data-share=close]")')) { wrapped = true; break; }
  }
  assert.equal(wrapped, true, 'Tab cycles without entering visual HTML preview');
  // Inert hit testing intentionally targets the parent, so click actual frame coordinates.
  const point = await evaluate(`(() => {
    const frame = document.querySelector('.share-html-preview');
    frame.scrollIntoView({ block: 'center' });
    const rect = frame.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + Math.min(rect.height / 2, 40) };
  })()`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  }
  assert.equal(await evaluate('document.activeElement.tagName === "IFRAME"'), false);
  await browser.press('Escape');
  assert.equal(await evaluate('Boolean(document.querySelector("#share-backdrop"))'), false);
  assert.equal(await evaluate('document.activeElement.id'), 'share-reading');
  await browser.click('.reading-detail-cards [data-reading-card]');
  await browser.wait('Boolean(document.querySelector("#card-viewer-identity"))', 'viewer');
  assert.equal(await evaluate('document.activeElement.id'), 'card-viewer-identity');
  await browser.press('Tab');
  assert.equal(await evaluate('document.activeElement.id'), 'card-viewer-identity');
  await browser.press('Escape');
  assert.equal(await evaluate('document.activeElement.hasAttribute("data-reading-card")'), true);
  await browser.click('#share-reading');
  await evaluate('history.pushState({}, "", "/history"); dispatchEvent(new PopStateEvent("popstate"))');
  assert.equal(await evaluate('Boolean(document.querySelector("#share-backdrop"))'), false);
  console.log('Dialog journey passed: share/viewer semantics, native Tab/Escape, restoration, route teardown');
});
