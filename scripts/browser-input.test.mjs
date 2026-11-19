import assert from 'node:assert/strict';
import test from 'node:test';
import { Browser } from './browser-fixture.mjs';

// Real Browser.send/response handling, but no sockets, processes or timers left pending.
function fakeBrowser(respond = () => ({})) {
  const calls = [];
  const socket = new EventTarget();
  socket.send = (data) => {
    const { id, method, params } = JSON.parse(data);
    calls.push({ method, params });
    const response = respond(method, params);
    queueMicrotask(() => socket.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ id, ...response }),
    })));
  };
  socket.close = () => {};
  return { browser: new Browser(socket), calls };
}

for (const [key, data, text, modifiers] of [
  ['Tab', { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }, undefined, 0],
  ['Tab', { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }, undefined, 8],
  ['Enter', { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, '\r', 0],
  ['Space', { key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }, ' ', 0],
  ['Escape', { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, undefined, 0],
]) {
  test(`native ${modifiers ? 'Shift+' : ''}${key} sends down/character data then release`, async () => {
    const { browser, calls } = fakeBrowser();
    await browser.press(key, { shift: modifiers === 8 });
    assert.deepEqual(calls, [
      { method: 'Input.dispatchKeyEvent', params: { type: 'keyDown', ...data, modifiers,
        ...(text ? { text, unmodifiedText: text } : {}) } },
      { method: 'Input.dispatchKeyEvent', params: { type: 'keyUp', ...data, modifiers } },
    ]);
  });
}

test('insertText sends exact Unicode text without selecting or focusing', async () => {
  const { browser, calls } = fakeBrowser();
  await browser.insertText('A question? 🌙');
  await browser.insertText('');
  assert.deepEqual(calls, [{ method: 'Input.insertText', params: { text: 'A question? 🌙' } }]);
});

test('replaceText edits only the currently focused field using native selection/deletion', async () => {
  const { browser, calls } = fakeBrowser();
  await browser.replaceText('Alpha Card 2');
  assert.deepEqual(calls, [
    ...['keyDown', 'keyUp'].map(type => ({ method: 'Input.dispatchKeyEvent', params: {
      type, key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65,
    } })),
    ...['keyDown', 'keyUp'].map(type => ({ method: 'Input.dispatchKeyEvent', params: {
      type, key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8,
    } })),
    { method: 'Input.insertText', params: { text: 'Alpha Card 2' } },
  ]);
});

test('tap uses observed unobscured stable center then touch start/end without move', async () => {
  const { browser, calls } = fakeBrowser((method, { expression }) => {
    if (method !== 'Runtime.evaluate') return {};
    const value = expression.includes('getBoundingClientRect') ? { x: 35, y: 75 } : true;
    return { result: { result: { value } } };
  });
  await browser.tap('[data-choose-card-id="2"]');
  assert.ok(calls.some(({ params }) => params.expression?.includes('elementFromPoint')));
  assert.deepEqual(calls.filter(({ method }) => method.startsWith('Input.')), [
    { method: 'Input.dispatchTouchEvent', params: { type: 'touchStart', touchPoints: [{ x: 35, y: 75, id: 1 }] } },
    { method: 'Input.dispatchTouchEvent', params: { type: 'touchEnd', touchPoints: [] } },
  ]);
});

test('tap refuses an obscured target rather than bypassing hit testing', async () => {
  const { browser, calls } = fakeBrowser((method, { expression }) => {
    const value = expression?.includes('getBoundingClientRect') ? { x: 35, y: 75 }
      : !expression?.includes('elementFromPoint');
    return method === 'Runtime.evaluate' ? { result: { result: { value } } } : {};
  });
  await assert.rejects(browser.tap('#covered'), /Unobscured input target: #covered/);
  assert.equal(calls.filter(({ method }) => method.startsWith('Input.')).length, 0);
});

test('tabTo observes focus after native backwards tabs and queued frames', async () => {
  let observations = 0;
  const { browser, calls } = fakeBrowser((method, { expression }) => {
    const value = expression?.includes('document.activeElement') ? ++observations === 3 : undefined;
    return method === 'Runtime.evaluate' ? { result: { result: { value } } } : {};
  });
  await browser.tabTo('#chosen-search', { shift: true, limit: 2 });
  assert.deepEqual(calls.map(({ method }) => method), [
    'Runtime.evaluate', 'Input.dispatchKeyEvent', 'Input.dispatchKeyEvent', 'Runtime.evaluate',
    'Runtime.evaluate', 'Input.dispatchKeyEvent', 'Input.dispatchKeyEvent', 'Runtime.evaluate', 'Runtime.evaluate',
  ]);
  assert.ok(calls.filter(({ method }) => method.startsWith('Input.')).every(({ params }) => params.modifiers === 8));
});

test('tabTo fails at its bound with selector/direction diagnostics', async () => {
  const { browser, calls } = fakeBrowser(() => ({ result: { result: { value: false } } }));
  await assert.rejects(browser.tabTo('#missing', { limit: 2 }), /Tab did not reach #missing within 2 steps/);
  assert.equal(calls.filter(({ method }) => method === 'Input.dispatchKeyEvent').length, 4);
});

for (const [label, run, failType] of [
  ['key down', b => b.press('Enter'), 'keyDown'],
  ['key release', b => b.press('Space'), 'keyUp'],
  ['text insertion', b => b.insertText('question'), undefined],
  ['touch start', b => b.tap('#card'), 'touchStart'],
  ['touch release', b => b.tap('#card'), 'touchEnd'],
]) {
  test(`${label} CDP failure propagates (no promised recovery input)`, async () => {
    const { browser, calls } = fakeBrowser((_method, params) => (
      params.type === failType ? { error: { message: `failed ${label}` } } : {}
    ));
    // Isolate dispatch from DOM acquisition; targetPoint is covered separately above.
    browser.targetPoint = async () => ({ x: 1, y: 2 });
    await assert.rejects(run(browser), new RegExp(`failed ${label}`));
    assert.equal(calls.at(-1).params.type, failType);
  });
}
