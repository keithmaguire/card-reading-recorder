import assert from 'node:assert/strict';
import { join } from 'node:path';
import { withBrowserFixture } from './browser-fixture.mjs';

// Parent-run only. No application globals, synthetic events, or API replacements.
// All writes except the explicitly selected saved-reading fixtures use real controls.
for (const width of [1280, 390]) {
  await withBrowserFixture(async (browser, { origin, fixtureDirectory }) => {
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 1100, deviceScaleFactor: 1, mobile: false });
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await browser.wait('Boolean(navigator.serviceWorker.controller)', 'worker control');
    const text = selector => browser.evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim()`);
    const header = async path => {
      if (await browser.evaluate('getComputedStyle(document.querySelector("#header-menu-toggle")).display !== "none" && !document.querySelector("#header-menu").classList.contains("open")')) {
        await browser.click('#header-menu-toggle');
      }
      await browser.click(`[data-header-nav="${path}"]`);
    };
    const home = async () => {
      await header('/');
      await browser.wait('Boolean(document.querySelector("#tile-new"))', 'Home');
    };
    const back = async (href, label) => {
      assert.equal(await text(`[data-back="${href}"]`), `← ${label}`);
      assert.equal(await browser.evaluate('Boolean(document.querySelector("[data-back]")?.textContent.match(/Go back|← Back/))'), false);
    };
    const key = async (name, code, number) => {
      for (const type of ['keyDown', 'keyUp']) await browser.send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: number });
    };
    const select = async (selector, index, expected) => {
      await browser.tabTo(selector);
      await key('Home', 'Home', 36);
      for (let n = 0; n < index; n++) await key('ArrowDown', 'ArrowDown', 40);
      await browser.press('Tab');
      assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).value`), expected);
    };
    const snapshot = () => browser.evaluate('JSON.parse(localStorage.getItem("card_reader_unfinished"))');

    assert.equal(await text('#tile-history .landing-tile-title'), 'History');
    await browser.click('#tile-browse');
    await back('/', 'Home');
    await browser.click('[data-browse-deck="alpha"]');
    await browser.wait('Boolean(document.querySelector("#browse-change-deck"))', 'Browse spread');
    assert.equal(await browser.evaluate('document.querySelectorAll("#browse-change-deck").length'), 1);
    assert.equal(await browser.evaluate('document.querySelectorAll("[data-back]").length'), 0);
    assert.equal(await text('#browse-change-deck'), 'Change deck');
    await browser.click('#browse-change-deck');
    await browser.wait('Boolean(document.querySelector("[data-browse-deck]"))', 'deck selection');
    await back('/', 'Home');
    await home();

    await browser.click('#tile-new');
    await back('/', 'Home');
    await browser.fill('#question', 'Clarity active reading');
    await browser.click('[data-deck-id="alpha"]');
    await browser.click('[data-count="1"]');
    await browser.click('#start-draw');
    await browser.wait('location.pathname === "/draw"', 'draw');
    await back('/new', 'Start a new reading');
    await browser.click('#reveal-all');
    await browser.fill('#interpretation', 'Keep interpretation and identity café');
    await browser.wait('JSON.parse(localStorage.getItem("card_reader_unfinished"))?.interpretationText === "Keep interpretation and identity café"', 'draft persisted');
    const active = await snapshot();
    assert.equal(active.deckId, 'alpha');
    assert.equal(active.drawnCards.length, 1);

    // Save Defaults must not replace an active, drawn and edited draft.
    await header('/settings');
    await back('/', 'Home');
    assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll(".settings-summary-label"), e => e.textContent.trim())'), ['Cached decks']);
    assert.equal(await browser.evaluate('document.querySelectorAll("#default-deck option").length'), 2);
    await select('#default-deck', 1, 'beta');
    await select('#default-count', 3, '4');
    await browser.click('#save-defaults');
    assert.deepEqual(await snapshot(), active);
    await home();
    await browser.click('#resume-draft');
    await browser.wait('location.pathname === "/draw"', 'Resume active reading');
    assert.equal(await browser.evaluate('document.querySelector("#interpretation").value'), active.interpretationText);
    assert.deepEqual(await snapshot(), active);
    await browser.click('#save-reading');
    await browser.wait('location.pathname.startsWith("/reading/")', 'saved active reading');
    await back('/history', 'History');
    const saved = await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings"))');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].deckId, 'alpha');
    assert.equal(saved[0].interpretation, active.interpretationText);
    assert.deepEqual(saved[0].cards.map(card => card.id), active.drawnCards.map(card => card.id));

    // Observe attempted downloads/popups/navigation, without replacing share APIs.
    await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: join(fixtureDirectory, 'downloads'), eventsEnabled: true });
    await browser.send('Page.setLifecycleEventsEnabled', { enabled: true });
    const mainFrameId = (await browser.send('Page.getFrameTree')).frameTree.frame.id;
    const sideEffects = [];
    const listener = ({ data }) => {
      const event = JSON.parse(data);
      const frame = event.params?.frame;
      const frameId = event.params?.frameId || frame?.id;
      const url = event.params?.url || frame?.url;
      // Rendering the required sandboxed preview navigates its child to srcdoc;
      // main-frame navigation, popups, downloads and any other URL remain failures.
      if (frameId && frameId !== mainFrameId && url === 'about:srcdoc'
        && ['Page.frameRequestedNavigation', 'Page.frameNavigated'].includes(event.method)) return;
      if (['Browser.downloadWillBegin', 'Page.windowOpen', 'Page.frameRequestedNavigation', 'Page.frameNavigated'].includes(event.method)) sideEffects.push(event);
    };
    browser.socket.addEventListener('message', listener);
    await browser.click('#share-reading');
    assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("[data-preview-mode]"), e => e.textContent.trim())'), ['Message', 'Email', 'Text', 'HTML']);
    assert.equal(await browser.evaluate('document.querySelector(".share-preview-controls").getAttribute("aria-label")'), 'Preview only: share format');
    assert.match(await text('.share-how-label'), /Preview only.*Use Share as to send or save/);
    assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll(".share-actions button, .share-actions a"), e => e.textContent.trim())'), ['Save as Text', 'Save as HTML', 'Send as Message', 'Send as email']);
    const readingPath = await browser.evaluate('location.pathname');
    for (const mode of ['message', 'email', 'save-text', 'save-html']) {
      await browser.click(`[data-preview-mode="${mode}"]`);
      await browser.wait('(() => { const f = document.querySelector("#share-preview-frame"); return f && f.textContent.trim() && !/Preparing preview|Couldn.t prepare/.test(f.textContent); })()', `prepared ${mode} preview`);
      assert.equal(await browser.evaluate(`document.querySelector('[data-preview-mode="${mode}"]').classList.contains('selected')`), true);
      assert.equal(await browser.evaluate('location.pathname'), readingPath);
      assert.deepEqual(sideEffects, [], `Preview ${mode} must not navigate, send, open a window or download`);
    }
    await browser.click('[data-share="close"]');
    browser.socket.removeEventListener('message', listener);

    await home();
    await browser.click('#tile-new');
    assert.equal(await browser.evaluate('document.querySelector("[data-deck-id].selected")?.dataset.deckId'), 'beta');
    assert.equal(await browser.evaluate('document.querySelector("[data-count].selected")?.dataset.count'), '4');
    await browser.fill('#question', 'Fresh setup after saving defaults');
    await browser.click('[data-deck-id="alpha"]');
    await browser.click('[data-count="2"]');
    await home();
    await browser.click('#tile-new');
    assert.equal(await browser.evaluate('document.querySelector("[data-deck-id].selected")?.dataset.deckId'), 'alpha', 'pending defaults consumed once');
    assert.equal(await browser.evaluate('document.querySelector("[data-count].selected")?.dataset.count'), '2');

    await home();
    await browser.click('#tile-practice');
    await browser.click('#start-draw');
    await browser.wait('location.pathname === "/draw"', 'Practice draw');
    await back('/practice', 'Reading setup');

    // Selected original saved fixture state, localStorage in this owned profile only.
    // Reload through Home, not injected app state or render calls.
    const fixtures = [
      { ...saved[0], id: 'clarity-match', question: 'Needle café reading' },
      { ...saved[0], id: 'clarity-other', question: 'Other consultation', interpretation: 'Unrelated interpretation' },
    ];
    await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify(fixtures))})`);
    await browser.send('Page.navigate', { url: `${origin}/` });
    await browser.wait('Boolean(document.querySelector("#tile-history"))', 'reloaded fixture Home');
    await browser.click('#tile-history');
    await back('/', 'Home');
    await browser.click('#history-search');
    let query = '';
    for (const character of 'Needle') {
      query += character;
      await browser.insertText(character);
      const observed = await browser.evaluate(`(() => { const e = document.querySelector('#history-search'); return { focused: document.activeElement === e, value: e.value, start: e.selectionStart, end: e.selectionEnd }; })()`);
      assert.deepEqual(observed, { focused: true, value: query, start: query.length, end: query.length });
    }
    assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("a[data-reading-id]"), e => e.dataset.readingId)'), ['clarity-match']);
    await browser.insertText(' missing');
    assert.equal(await browser.evaluate('document.querySelectorAll("a[data-reading-id]").length'), 0);
    await browser.replaceText('Needle');
    await browser.wait('Boolean(document.querySelector("a[data-reading-id]"))', 'restored filter');
    assert.equal(await browser.evaluate('document.querySelector("a[data-reading-id]").contains(document.querySelector("[data-delete-reading-id]"))'), false);
    await browser.tabTo('a[data-reading-id="clarity-match"]');
    await browser.press('Enter');
    await browser.wait('location.pathname === "/reading/clarity-match"', 'native keyboard reading link');
    assert.equal(await browser.evaluate('JSON.parse(localStorage.getItem("card_reader_readings")).length'), 2, 'opening does not delete');
    await back('/history', 'History');
    await browser.click('[data-back="/history"]');
    await browser.wait('Boolean(document.querySelector("#history-search"))', 'return to filtered History');
    assert.equal(await browser.evaluate('document.querySelector("#history-search").value'), 'Needle');
    assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll("a[data-reading-id]"), e => e.dataset.readingId)'), ['clarity-match']);
    console.log(`UI clarity journey passed: ${width}px (real controls, native input, owned profile)`);
  }, { staticOnly: true });
}
