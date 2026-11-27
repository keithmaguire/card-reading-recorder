// Run explicitly with: node web/card-viewer.browser.mjs
// Uses only local production markup/CSS, a data-URL image, and an owned Chrome profile.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { escapeHtml } from "./app-core.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = await mkdtemp("/tmp/4gq8-policy-chrome-");
const evidencePath = process.env.VIEWER_EVIDENCE_PATH || "/tmp/4gq8-policy-browser-evidence.json";
const chrome = spawn(process.env.CHROME_BIN || "/usr/bin/google-chrome", [
  "--headless", "--no-sandbox", "--disable-gpu", "--no-proxy-server",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore" });
let launchError;
chrome.on("error", (error) => { launchError = error; });
let ws;
let failure;
const evidence = [];

async function stopChrome() {
  if (chrome.exitCode !== null || chrome.signalCode !== null || launchError) return;
  const exited = once(chrome, "exit");
  chrome.kill("SIGTERM");
  if (!await Promise.race([exited.then(() => true), sleep(3000).then(() => false)])) {
    chrome.kill("SIGKILL");
    assert.ok(await Promise.race([exited.then(() => true), sleep(3000).then(() => false)]), "owned Chrome exits after SIGKILL");
  }
}

try {
  const [css, source] = await Promise.all([
    readFile(new URL("./design/styles.css", import.meta.url), "utf8"),
    readFile(new URL("./app.js", import.meta.url), "utf8"),
  ]);
  const renderer = source.slice(source.indexOf("function renderCardViewerOverlay("), source.indexOf("function openSharedViewer("));
  const render = new Function("escapeHtml", `${renderer}; return renderCardViewerOverlay;`)(escapeHtml);
  const dialogSource = (await readFile(new URL('./dialog-lifecycle.js', import.meta.url), 'utf8')).replace(/^export /gm, '');
  const handlers = source.slice(source.indexOf("function bindCardViewerOverlay("), source.indexOf("function renderReading("));
  let port;
  for (let i = 0; i < 100; i++) {
    if (launchError) throw launchError;
    try { port = (await readFile(`${profile}/DevToolsActivePort`, "utf8")).split("\n")[0]; break; } catch {}
    await sleep(100);
  }
  assert.ok(port, "Chrome debugging port available");
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(5000) })).json();
  ws = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await Promise.race([once(ws, "open"), sleep(5000).then(() => { throw Error("Chrome WebSocket timeout"); })]);
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(Error(`CDP timeout: ${method}`)); }, 5000);
    pending.set(key, { resolve, reject, timer });
    ws.send(JSON.stringify({ id: key, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await send("Page.enable");
  const { frameTree } = await send("Page.getFrameTree");
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  let keyEvidence;
  const keyCodes = { End: 35, Home: 36, ArrowDown: 40, ArrowRight: 39, Escape: 27 };
  const key = async (key) => {
    assert.ok(keyCodes[key], `Native key metadata is defined for ${key}`);
    const metadata = { key, code: key, windowsVirtualKeyCode: keyCodes[key], nativeVirtualKeyCode: keyCodes[key] };
    const diagnostic = { metadata, samples: [] };
    keyEvidence.push(diagnostic);
    diagnostic.focusBefore = await evaluate(`(() => {
      const describe = element => ({ tag: element.tagName, id: element.id, className: element.className,
        role: element.getAttribute('role'), label: element.getAttribute('aria-label') });
      window.nativeKeyEvents = [];
      window.nativeKeyObserver = event => {
        const record = { type: event.type, key: event.key, code: event.code, keyCode: event.keyCode,
          which: event.which, isTrusted: event.isTrusted, target: describe(event.target) };
        nativeKeyEvents.push(record);
        queueMicrotask(() => { record.defaultPrevented = event.defaultPrevented; });
      };
      window.addEventListener('keydown', nativeKeyObserver);
      window.addEventListener('keyup', nativeKeyObserver);
      return describe(document.activeElement);
    })()`);
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...metadata });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...metadata });
    const started = performance.now();
    let stableSince = started;
    let previous;
    diagnostic.outcome = "timeout";
    // Require a quiet interval, not one fixed sleep: native smooth scrolling can
    // start asynchronously and must finish within this bounded observation window.
    while (performance.now() - started < 2500) {
      const sample = await evaluate(`(() => {
        const identity = document.querySelector('.card-zoom-identity');
        return { top: identity.scrollTop, max: identity.scrollHeight - identity.clientHeight };
      })()`);
      const now = performance.now();
      diagnostic.samples.push({ elapsed: now - started, ...sample });
      if (previous === undefined || Math.abs(sample.top - previous) > 0.01) stableSince = now;
      previous = sample.top;
      if (now - stableSince >= 250) { diagnostic.outcome = "settled"; break; }
      await sleep(25);
    }
    Object.assign(diagnostic, await evaluate(`(() => {
      window.removeEventListener('keydown', nativeKeyObserver);
      window.removeEventListener('keyup', nativeKeyObserver);
      const element = document.activeElement;
      return { events: nativeKeyEvents, focusAfter: { tag: element.tagName, id: element.id,
        className: element.className, role: element.getAttribute('role'), label: element.getAttribute('aria-label') } };
    })()`));
    assert.equal(diagnostic.outcome, "settled", JSON.stringify(diagnostic));
    assert.equal(diagnostic.events.length, 2, JSON.stringify(diagnostic));
    assert.ok(diagnostic.events.every(event => event.isTrusted && event.code === metadata.code && event.keyCode === metadata.windowsVirtualKeyCode), JSON.stringify(diagnostic));
    return diagnostic;
  };
  const touch = async (x, y, dx, dy, cancel = false) => {
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) {
      await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx * step / 8, y: y + dy * step / 8 }] });
      await sleep(25);
    }
    await send("Input.dispatchTouchEvent", { type: cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
    await sleep(250);
  };
  const image = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="700"><rect width="400" height="700" fill="#765"/></svg>');
  const labels = [
    { name: "The extraordinarily long card name — café & moonlight ".repeat(2), context: '<img src=x onerror="bad"> & "雪" ' + "A long saved deck label ".repeat(3) },
    { name: "UnbrokenName" + "W".repeat(100), context: "UnbrokenContext" + "W".repeat(180) },
  ];
  for (const [width, height] of [[1366, 900], [1366, 600], [390, 844], [390, 667], [390, 568]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    for (const [labelIndex, label] of labels.entries()) {
      for (const mode of ["image", "placeholder", "face-down-image", "face-down-placeholder"]) {
        const isRevealed = !mode.startsWith("face-down");
        const markup = render({
          card: { name: label.name, imagePath: mode === "image" ? image : "" },
          deckCardback: mode === "face-down-image" ? image : "",
          isRevealed, captionPrefix: label.context, countLabel: "1 of 1",
        });
        await send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<!doctype html><meta charset="utf-8"><style>${css}</style>${markup}` });
        await evaluate(`(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map(image => image.decode()));
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        })()`);
        await evaluate(`
          window.disposeViewerDialog?.({ restore: false });
          window.disposeViewerDialog = null;
          window.restoreViewerFocus = null;
          (() => { ${dialogSource}; window.activateDialog = activateDialog; })();
          window.removeEventListener('keydown', window.viewerKeydown);
          window.appState = { viewer: { kind: 'browse', index: 0 } };
          window.viewerEvents = { shifts: 0, closes: 0, flips: 0, trustedTouches: 0, cancelledTouches: 0 };
          window.shiftSharedViewer = delta => { appState.viewer.index = (appState.viewer.index + delta + 3) % 3; viewerEvents.shifts++; };
          window.closeSharedViewer = () => { window.disposeViewerDialog?.(); appState.viewer.kind = null; viewerEvents.closes++; };
          ${handlers}
          window.viewerKeydown = handleGlobalKeydown;
          window.addEventListener('keydown', window.viewerKeydown);
          bindCardViewerOverlay({ onShift: shiftSharedViewer, onClose: closeSharedViewer, onFlip: () => viewerEvents.flips++ });
          document.addEventListener('touchend', event => {
            if (event.isTrusted) viewerEvents.trustedTouches++;
            if (event.defaultPrevented) viewerEvents.cancelledTouches++;
          }, { once: true });
        `);
        const result = await evaluate(`(() => {
          const q = selector => document.querySelector(selector);
          const rect = element => {
            const r = element.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
          };
          const fits = element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            const bounds = element.getBoundingClientRect();
            return [...range.getClientRects()].every(r => r.left >= bounds.left - 1 && r.right <= bounds.right + 1);
          };
          const hints = q('.card-zoom-hints'), context = q('.card-zoom-context');
          const identity = q('.card-zoom-identity');
          const primary = q('.zoom-card-name') || q('.card-zoom-caption strong');
          const media = q('.card-zoom-image') || q('.card-zoom-placeholder');
          return {
            hint: parseFloat(getComputedStyle(hints).fontSize),
            name: parseFloat(getComputedStyle(primary).fontSize),
            count: parseFloat(getComputedStyle(context).fontSize),
            gap: rect(hints).top - rect(identity).bottom,
            identity: rect(identity), hints: rect(hints),
            scrollHeight: identity.scrollHeight, clientHeight: identity.clientHeight,
            identityLabel: identity.getAttribute('aria-label'), identityTabIndex: identity.tabIndex,
            identityRole: identity.getAttribute('role'),
            contextOverflow: context.scrollWidth - context.clientWidth,
            contextTextFits: fits(context), nameTextFits: fits(primary),
            contextText: context.textContent, primaryText: primary.textContent,
            captionImages: q('.card-zoom-caption').querySelectorAll('img').length,
            instructions: [...hints.children].map(el => el.textContent),
            caption: rect(q('.card-zoom-caption')), figure: rect(q('.card-zoom-figure')),
            media: rect(media), flip: q('.card-zoom-flip') && rect(q('.card-zoom-flip')),
            image: media.tagName === 'IMG',
          };
        })()`);
        const row = { width, height, mode, labelIndex, ...result };
        evidence.push(row);
        keyEvidence = row.keyInputs = [];
        const message = JSON.stringify(row);
        assert.ok(result.hint < result.name && result.hint < result.count, message);
        assert.ok(result.gap >= 8, message);
        assert.equal(result.identityRole, "region");
        assert.equal(result.identityLabel, "Card name, context and count");
        assert.equal(result.identityTabIndex, 0);
        assert.ok(result.caption.height <= result.figure.height * 0.45 + 1, message);
        assert.ok(result.media.height >= Math.min(200, result.figure.height * 0.5), message);
        assert.ok(result.contextOverflow <= 1 && result.contextTextFits && result.nameTextFits, message);
        assert.equal(result.contextText, `${label.context} · 1 of 1`);
        assert.equal(result.primaryText, isRevealed ? label.name : "Face down - click to turn over");
        assert.equal(result.captionImages, 0);
        assert.deepEqual(result.instructions, ["Swipe left/right or use arrow keys", "Swipe up/down or press Escape to close"]);
        for (const box of [result.figure, result.media, result.caption, result.identity, result.hints, result.flip].filter(Boolean)) {
          assert.ok(box.top >= 0 && box.bottom <= height && box.left >= 0 && box.right <= width, message);
          assert.ok(box.width > 0 && box.height > 0, message);
          assert.ok(box.top >= result.figure.top && box.bottom <= result.figure.bottom, message);
        }
        assert.ok(result.media.bottom <= result.caption.top, message);
        if (result.flip) {
          assert.ok(result.flip.bottom <= result.caption.top, message);
          assert.ok(result.media.top >= result.flip.top && result.media.bottom <= result.flip.bottom, message);
        }
        if (result.image) {
          // The border box differs by its two 1px borders; the image itself must not distort.
          assert.ok(Math.abs((result.media.width - 2) / (result.media.height - 2) - 400 / 700) < 0.01, message);
        }
        await evaluate("document.querySelector('.card-zoom-identity').focus()");
        await key("End");
        const endpoint = await evaluate(`(() => {
          const identity = document.querySelector('.card-zoom-identity');
          const context = document.querySelector('.card-zoom-context');
          const range = document.createRange();
          range.setStart(context.firstChild, context.textContent.length - '1 of 1'.length);
          range.setEnd(context.firstChild, context.textContent.length);
          const viewport = identity.getBoundingClientRect();
          const countRects = [...range.getClientRects()].map(r => ({ top: r.top, bottom: r.bottom,
            left: r.left, right: r.right, width: r.width, height: r.height }));
          return { top: identity.scrollTop, max: identity.scrollHeight - identity.clientHeight, countRects,
            countVisible: countRects.length > 0 && countRects.every(r => r.width > 0 && r.height > 0 &&
              r.top >= viewport.top - 1 && r.bottom <= viewport.bottom + 1 &&
              r.left >= viewport.left - 1 && r.right <= viewport.right + 1),
            index: appState.viewer.index, kind: appState.viewer.kind };
        })()`);
        row.endpoint = endpoint;
        assert.ok(endpoint.countVisible, JSON.stringify(row));
        assert.ok(Math.abs(endpoint.top - endpoint.max) <= 1, JSON.stringify(row));
        assert.equal(endpoint.index, 0);
        assert.equal(endpoint.kind, "browse");
        await key("Home");
        const home = await evaluate("({ top: document.querySelector('.card-zoom-identity').scrollTop, ...appState.viewer })");
        row.home = home;
        assert.ok(Math.abs(home.top) <= 1, JSON.stringify(row));
        assert.equal(home.index, 0);
        assert.equal(home.kind, "browse");
        if (endpoint.max > 0) {
          await key("ArrowDown");
          const keyboard = await evaluate("({ top: document.querySelector('.card-zoom-identity').scrollTop, ...appState.viewer })");
          row.keyboard = keyboard;
          assert.ok(keyboard.top > home.top, JSON.stringify(row));
          assert.equal(keyboard.index, 0);
          assert.equal(keyboard.kind, "browse");
          await key("Home");
          const touchHome = await evaluate("({ top: document.querySelector('.card-zoom-identity').scrollTop, ...appState.viewer })");
          row.touchHome = touchHome;
          assert.ok(Math.abs(touchHome.top) <= 1, JSON.stringify(row));
          assert.equal(touchHome.index, 0);
          assert.equal(touchHome.kind, "browse");
          const x = result.identity.left + result.identity.width / 2;
          const y = result.identity.bottom - 12;
          await touch(x, y, 0, -Math.min(100, result.identity.height - 24));
          const scrolled = await evaluate("({ top: document.querySelector('.card-zoom-identity').scrollTop, ...appState.viewer, ...viewerEvents })");
          row.touch = scrolled;
          assert.ok(scrolled.top > touchHome.top, JSON.stringify(row));
          assert.equal(scrolled.index, 0);
          assert.equal(scrolled.kind, "browse");
          assert.equal(scrolled.cancelledTouches, 0);
          assert.ok(scrolled.trustedTouches > 0);
        }
        // Production figure listeners must also isolate horizontal identity input,
        // cancellation and an endpoint outside the identity viewport.
        await touch(result.identity.left + 20, result.identity.top + 12, 90, 0, true);
        await touch(result.identity.left + 20, result.identity.top + 12, 90, -50);
        assert.deepEqual(await evaluate("({ ...appState.viewer, shifts: viewerEvents.shifts, closes: viewerEvents.closes })"),
          { kind: "browse", index: 0, shifts: 0, closes: 0 });
        // Hints remain part of the normal gesture surface, not the scroll region.
        await touch(result.hints.left + 40, result.hints.top + 10, 90, 0);
        assert.equal(await evaluate("appState.viewer.index"), 2);
        await evaluate("document.querySelector('.card-zoom-identity').blur()");
        await key("ArrowRight");
        assert.equal(await evaluate("appState.viewer.index"), 0);
        await touch(result.hints.left + 40, result.hints.top + 10, 0, -80);
        assert.equal(await evaluate("viewerEvents.closes"), 1);
        await evaluate("appState.viewer.kind = 'browse'; document.querySelector('.card-zoom-identity').focus()");
        await key("Escape");
        assert.equal(await evaluate("viewerEvents.closes"), 2);
        if (!isRevealed) {
          await evaluate("document.querySelector('#card-viewer-flip').click()");
          assert.equal(await evaluate("viewerEvents.flips"), 1);
        }
      }
    }
  }
  console.log(`PASS ${evidence.length} Chrome viewer fixtures: geometry, aspect ratio, typography, escaping, rendered count, native keyboard/touch scrolling and production gestures`);
} catch (error) {
  failure = error;
  console.error(error);
} finally {
  try { await writeFile(evidencePath, JSON.stringify(evidence, null, 2) + "\n"); } catch (error) { failure ??= error; }
  ws?.close();
  try {
    await stopChrome();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (error) { console.error("Cleanup:", error); failure ??= error; }
}
if (failure) process.exitCode = 1;
