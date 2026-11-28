import assert from 'node:assert/strict';
import { withBrowserFixture } from './browser-fixture.mjs';

await withBrowserFixture(async browser => {
  const visible = async () => {
    const state = await browser.evaluate(`(() => {
      const q = document.querySelector('#question');
      return { value: q.value, height: q.clientHeight, scroll: q.scrollHeight,
        focused: document.activeElement === q };
    })()`);
    assert.ok(state.scroll <= state.height + 1, JSON.stringify(state));
    return state;
  };
  const viewport = async width => {
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  };
  await browser.click('#tile-new');
  await viewport(390);
  // Force the fallback in Chromium too: native field-sizing is not Firefox evidence.
  await browser.evaluate(`document.head.appendChild(Object.assign(document.createElement('style'), {id:'question-fallback-test', textContent:'#question { field-sizing: fixed; }'}))`);
  const long = ('A long consultation with wrapped words and café ✦. '.repeat(20) + '\n').repeat(12);
  await browser.click('#question');
  await browser.insertText(long); // Native editing pipeline, also used by CDP paste insertion.
  const narrow = await visible();
  assert.equal(narrow.value, long);
  assert.equal(narrow.focused, true);
  await browser.press('Enter');
  assert.equal((await visible()).value, long + '\n');
  await viewport(1280);
  assert.ok((await visible()).height < narrow.height);
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
  assert.ok((await visible()).height < narrow.height);
  await browser.insertText(long);
  await browser.click('[data-deck-id="alpha"]');
  await browser.evaluate(`document.querySelector('#start-draw').scrollIntoView()`);
  assert.ok(await browser.evaluate('window.scrollY > 0'));
  await browser.click('#start-draw');
  await browser.wait('location.pathname === "/draw"', 'draw');
  try { await browser.click('#edit-setup'); }
  catch (error) {
    console.error('Edit setup failure geometry:', await browser.evaluate(`(() => {
      const e = document.querySelector('#edit-setup'), r = e?.getBoundingClientRect();
      return { path: location.pathname, scrollY, viewport: [innerWidth, innerHeight],
        documentHeight: document.documentElement.scrollHeight,
        target: r ? {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height} : null,
        active: document.activeElement?.id, fonts: document.fonts.status,
        headingHeight: document.querySelector('.section-header')?.getBoundingClientRect().height };
    })()`));
    throw error;
  }
  await browser.wait('location.pathname === "/new" && Boolean(document.querySelector("#question"))', 'Edit setup rendered');
  assert.equal((await visible()).value, long);
  await browser.click('[data-header-nav="/"]');
  await browser.click('#resume-draft');
  await browser.wait('location.pathname === "/new"', 'resume setup');
  assert.equal((await visible()).value, long);
  await browser.click('[data-header-nav="/"]');
  await browser.evaluate(`document.querySelector('#question-fallback-test').remove()`);
  await browser.click('#tile-practice');
  await browser.wait('location.pathname === "/practice" && Boolean(document.querySelector("#question"))', 'Practice setup rendered');
  assert.ok((await visible()).value.length > 0);
  await browser.fill('#question', long);
  await visible();
  await viewport(390);
  await visible();
  console.log('Question autogrow: native input/deletion, fallback, resize, edit setup and practice passed');
});
