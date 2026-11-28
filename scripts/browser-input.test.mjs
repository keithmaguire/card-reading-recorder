import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { Browser } from './browser-fixture.mjs';

// Real Browser.send/response handling, but no sockets, processes or timers left pending.
function fakeBrowser(respond = () => ({}), options) {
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
  return { browser: new Browser(socket, options), calls };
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

// Execute the actual page-side expression rather than supplying its expected result.
function geometryBrowser({ rect = { left: 10, top: 50, right: 60, bottom: 100 }, hit = true, sample, query, scroll, targetTimeout = 500 } = {}) {
  let observations = 0, queries = 0, scrolls = 0;
  const points = [];
  const element = {
    isConnected: true, disabled: false,
    getClientRects: () => [rect],
    scrollIntoView: () => scroll?.(++scrolls, element),
    getBoundingClientRect: () => {
      observations++;
      sample?.(observations, element);
      return rect;
    },
    contains: node => node === element,
  };
  const document = {
    querySelector: () => query ? query(++queries, element) : element,
    elementFromPoint: (x, y) => {
      points.push({ x, y });
      return (typeof hit === 'function' ? hit(observations) : hit) ? element : {};
    },
  };
  return { ...fakeBrowser((method, { expression }) => method === 'Runtime.evaluate'
    ? { result: { result: { value: runInNewContext(expression, { document, innerWidth: 100, innerHeight: 100 }) } } }
    : {}, { targetTimeout }), points, scrollCount: () => scrolls };
}

test('tap uses observed unobscured stable center then touch start/end without move', async () => {
  const { browser, calls } = geometryBrowser();
  await browser.tap('[data-choose-card-id="2"]');
  assert.ok(calls.some(({ params }) => params.expression?.includes('elementFromPoint')));
  assert.deepEqual(calls.filter(({ method }) => method.startsWith('Input.')), [
    { method: 'Input.dispatchTouchEvent', params: { type: 'touchStart', touchPoints: [{ x: 35, y: 75, id: 1 }] } },
    { method: 'Input.dispatchTouchEvent', params: { type: 'touchEnd', touchPoints: [] } },
  ]);
});

test('tap refuses an obscured target rather than bypassing hit testing', async () => {
  const { browser, calls } = geometryBrowser({ hit: false, targetTimeout: 50 });
  await assert.rejects(browser.tap('#covered'), /Unobscured input target: #covered/);
  assert.equal(calls.filter(({ method }) => method.startsWith('Input.')).length, 0);
});

for (const [label, rect, expected] of [
  ['tall', { left: 10, top: -20, right: 90, bottom: 1000 }, { x: 50, y: 50 }],
  ['clipped', { left: -100, top: 80, right: 20, bottom: 180 }, { x: 10, y: 90 }],
]) {
  test(`click uses the visible intersection of a ${label} target`, async () => {
    const { browser, calls, points } = geometryBrowser({ rect });
    await browser.click('#interpretation');
    assert.deepEqual(points, [expected, expected]);
    assert.deepEqual(calls.filter(({ method }) => method.startsWith('Input.')), [
      { method: 'Input.dispatchMouseEvent', params: { type: 'mousePressed', ...expected, button: 'left', clickCount: 1 } },
      { method: 'Input.dispatchMouseEvent', params: { type: 'mouseReleased', ...expected, button: 'left', clickCount: 1 } },
    ]);
  });
}

for (const rect of [
  { left: 110, top: 20, right: 130, bottom: 40 },
  { left: 10, top: -40, right: 30, bottom: -10 },
  { left: 10, top: 100, right: 30, bottom: 120 },
  { left: 10, top: 10, right: 10, bottom: 30 },
]) {
  test(`click rejects empty viewport intersection ${JSON.stringify(rect)}`, async () => {
    const { browser, calls } = geometryBrowser({ rect, targetTimeout: 50 });
    await assert.rejects(browser.click('#outside'), /Visible input target: #outside/);
    assert.equal(calls.filter(({ method }) => method.startsWith('Input.')).length, 0);
  });
}

test('sampling follows moving geometry and returns only a freshly hit-tested stable point', async () => {
  const rect = { left: 10, top: 10, right: 30, bottom: 30 };
  const { browser, points } = geometryBrowser({ rect, sample: n => {
    if (n === 2) { rect.left = 30; rect.right = 50; }
  } });
  assert.deepEqual(await browser.targetPoint('#moving'), { x: 40, y: 20 });
  assert.deepEqual(points, [{ x: 20, y: 20 }, { x: 40, y: 20 }, { x: 40, y: 20 }]);
});

test('acquisition survives a visible target shifting outside the viewport before settling', async () => {
  const rect = { left: 10, top: 10, right: 30, bottom: 30 };
  const { browser, calls, points } = geometryBrowser({ rect, sample: n => {
    rect.top = n === 2 ? 120 : 10;
    rect.bottom = n === 2 ? 140 : 30;
  } });
  await browser.click('#edit-setup');
  assert.deepEqual(points, Array(3).fill({ x: 20, y: 20 }));
  assert.equal(calls.filter(({ method }) => method === 'Input.dispatchMouseEvent').length, 2);
});

test('acquisition re-scrolls the current connected target after layout moves it offscreen', async () => {
  const rect = { left: 10, top: 10, right: 30, bottom: 30 };
  const { browser, calls, points, scrollCount } = geometryBrowser({ rect,
    sample: n => { if (n === 2) { rect.top = 120; rect.bottom = 140; } },
    scroll: n => { if (n === 2) { rect.top = 30; rect.bottom = 50; } },
  });
  await browser.tap('#edit-setup');
  assert.equal(scrollCount(), 2);
  assert.deepEqual(points, [{ x: 20, y: 20 }, { x: 20, y: 40 }, { x: 20, y: 40 }]);
  assert.deepEqual(calls.filter(({ method }) => method.startsWith('Input.')), [
    { method: 'Input.dispatchTouchEvent', params: { type: 'touchStart', touchPoints: [{ x: 20, y: 40, id: 1 }] } },
    { method: 'Input.dispatchTouchEvent', params: { type: 'touchEnd', touchPoints: [] } },
  ]);
});

test('occlusion clears only after re-scroll and still requires two fresh hit-tested samples', async () => {
  let covered = true;
  const { browser, calls, points, scrollCount } = geometryBrowser({
    hit: () => !covered,
    scroll: n => { if (n === 2) covered = false; },
  });
  await browser.click('#covered-until-scroll');
  assert.equal(scrollCount(), 2);
  assert.equal(points.length, 3, 'covered sample must not count toward stability');
  assert.deepEqual(calls.map(({ method }) => method), [
    'Runtime.evaluate', 'Runtime.evaluate', 'Runtime.evaluate',
    'Input.dispatchMouseEvent', 'Input.dispatchMouseEvent',
  ]);
});

for (const state of ['missing', 'disconnected', 'disabled', 'no rects', 'occluded']) {
  test(`acquisition resets stability across transient ${state}`, async () => {
    const { browser, calls, points } = geometryBrowser({
      query: (n, element) => {
        element.isConnected = !(state === 'disconnected' && n === 2);
        element.disabled = state === 'disabled' && n === 2;
        element.getClientRects = () => state === 'no rects' && n === 2 ? [] : [{}];
        return state === 'missing' && n === 2 ? null : element;
      },
      hit: n => !(state === 'occluded' && n === 2),
    });
    await browser.click('#transient');
    const samples = calls.filter(({ method }) => method === 'Runtime.evaluate');
    assert.equal(samples.length, 4, 'must acquire two new valid samples after the interruption');
    assert.equal(points.length, state === 'occluded' ? 4 : 3);
    assert.equal(calls.filter(({ method }) => method === 'Input.dispatchMouseEvent').length, 2);
  });
}

for (const state of ['missing', 'disconnected', 'disabled', 'no rects', 'moving']) {
  test(`persistent ${state} has a short bounded acquisition and no native dispatch`, async () => {
    const rect = { left: 10, top: 10, right: 30, bottom: 30 };
    const { browser, calls } = geometryBrowser({ rect, targetTimeout: 50,
      query: (_n, element) => {
        if (state === 'missing') return null;
        if (state === 'disconnected') element.isConnected = false;
        if (state === 'disabled') element.disabled = true;
        if (state === 'no rects') element.getClientRects = () => [];
        return element;
      },
      sample: n => { if (state === 'moving') rect.left = n % 2; },
    });
    const started = Date.now();
    await assert.rejects(browser.tap('#persistent'), state === 'moving'
      ? /Timed out waiting for stable #persistent/
      : /Timed out waiting for Visible input target: #persistent/);
    assert.ok(Date.now() - started < 1000, 'configured 50ms deadline must not become the default 10 seconds');
    assert.equal(calls.filter(({ method }) => method.startsWith('Input.')).length, 0);
  });
}

for (const responseMode of ['unanswered', 'delayed']) {
  test(`acquisition bounds ${responseMode} socket responses and ignores late replies`, async () => {
    const socket = new EventTarget();
    const calls = [], timers = [], lateReplies = [];
    const reply = id => socket.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ id, result: { result: { value: {
        x: 20, y: 20, left: 10, top: 10, right: 30, bottom: 30, hit: true,
      } } } }),
    }));
    socket.send = data => {
      const request = JSON.parse(data);
      calls.push(request);
      if (responseMode === 'delayed' && calls.length === 1) {
        // Spend part of the acquisition budget on the first real CDP response.
        timers.push(setTimeout(() => reply(request.id), 20));
      } else {
        lateReplies.push(request.id);
        if (responseMode === 'delayed') timers.push(setTimeout(() => reply(request.id), 100));
      }
    };
    socket.close = () => {};
    const browser = new Browser(socket, { targetTimeout: 60 });
    try {
      const started = performance.now();
      await assert.rejects(browser.tap('#slow-socket'), /CDP timeout: Runtime.evaluate/);
      const elapsed = performance.now() - started;
      assert.ok(elapsed >= 45 && elapsed < 500, `60ms acquisition budget took ${elapsed}ms`);
      assert.equal(calls.length, responseMode === 'delayed' ? 2 : 1, 'no retry after CDP timeout');
      assert.ok(calls.every(({ method }) => method === 'Runtime.evaluate'), 'no native input');
      assert.equal(browser.pending.size, 0, 'timed-out requests are removed');
      if (responseMode === 'delayed') await new Promise(resolve => setTimeout(resolve, 120));
      else lateReplies.forEach(reply);
      assert.equal(browser.pending.size, 0, 'late responses cannot revive timed-out requests');
      assert.ok(calls.every(({ method }) => method === 'Runtime.evaluate'), 'late responses cannot dispatch input');
    } finally {
      timers.forEach(clearTimeout);
      browser.close();
    }
  });
}

test('acquisition propagates CDP evaluation errors immediately without dispatch or retry', async () => {
  const { browser, calls } = fakeBrowser(() => ({ error: { message: 'geometry CDP failure' } }), { targetTimeout: 50 });
  await assert.rejects(browser.click('#broken'), /geometry CDP failure/);
  assert.equal(calls.length, 1);
  assert.equal(browser.pending.size, 0);
});

test('sampling rejects a target covered after its first observation', async () => {
  const { browser, calls } = geometryBrowser({ hit: n => n === 1, targetTimeout: 50 });
  await assert.rejects(browser.click('#covered-later'), /Unobscured input target: #covered-later/);
  assert.equal(calls.filter(({ method }) => method.startsWith('Input.')).length, 0);
});

for (const property of ['isConnected', 'disabled']) {
  test(`sampling rejects a target whose ${property} changes`, async () => {
    const { browser, calls } = geometryBrowser({ targetTimeout: 50, sample: (n, element) => {
      if (n === 1) element[property] = property === 'disabled';
    } });
    await assert.rejects(browser.click('#changed'), /Visible input target: #changed/);
    assert.equal(calls.filter(({ method }) => method.startsWith('Input.')).length, 0);
  });
}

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
