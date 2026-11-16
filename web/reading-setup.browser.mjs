// Run explicitly with: node web/reading-setup.browser.mjs
// Local production markup, CSS and setup handlers; deterministic deck, no bootstrap/SW.
// Requires Chrome (CHROME_BIN overrides /usr/bin/google-chrome) and Node with WebSocket.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { withCleanup } from "./reading-setup-cleanup.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = new URL("./", import.meta.url);
const source = await readFile(new URL("app.js", root), "utf8");
assert.match(source, /bootstrap\(\);\s*$/);
const fixture = source.replace(/bootstrap\(\);\s*$/, `
  window.setupTest = { calls: { cache: 0, draw: 0, routes: [] },
    get draft() { return appState.draft; } };
  const originalCache = cacheDeckAssets, originalDraw = drawCards, originalNavigate = navigate;
  cacheDeckAssets = (...args) => { setupTest.calls.cache++; return originalCache(...args); };
  drawCards = (...args) => { setupTest.calls.draw++; return originalDraw(...args); };
  navigate = (...args) => { setupTest.calls.routes.push(args[0]); return originalNavigate(...args); };
  appState.decks = [{ id: 'fixture', label: 'Local test deck', cards: [
    { id: 'one', name: 'Sun' }, { id: 'two', name: 'Moon' }, { id: 'three', name: 'Star' }
  ] }];
  renderCurrentRoute(true);
`);
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path === "/app.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.end(fixture);
      return;
    }
    const file = path === "/new" ? "index.html" : path.slice(1);
    if (!/^[\w./-]+$/.test(file) || file.split("/").includes("..")) {
      response.writeHead(404).end();
      return;
    }
    const body = await readFile(new URL(file, root));
    const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css"
      : file.endsWith(".svg") ? "image/svg+xml" : "text/html";
    response.setHeader("Content-Type", type);
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
let chrome, profile, ws, launchError;
let layouts = 0, activations = 0;
await withCleanup(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  profile = await mkdtemp("/tmp/reading-setup-chrome-");
  chrome = spawn(process.env.CHROME_BIN || "/usr/bin/google-chrome", [
    "--headless", "--no-sandbox", "--disable-gpu", "--no-proxy-server",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  chrome.on("error", (error) => { launchError = error; });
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
  const wait = async (expression) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return;
      await sleep(50);
    }
    throw Error(`Timed out: ${expression}`);
  };
  const click = async (selector) => {
    const point = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
  };
  const key = async (name, shift = false) => {
    const code = { Enter: 13, Space: 32, Tab: 9 }[name];
    const metadata = { key: name === "Space" ? " " : name, code: name,
      windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers: shift ? 8 : 0 };
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...metadata });
    // Chrome needs the native character event for Enter's default button action.
    if (name !== "Tab") {
      const text = name === "Enter" ? "\r" : " ";
      await send("Input.dispatchKeyEvent", { type: "char", ...metadata, text, unmodifiedText: text });
    }
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...metadata });
  };
  const selector = (mode) => `[data-selection-mode="${mode}"]`;
  await send("Page.enable");
  for (const width of [1366, 390, 320]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${base}/new` });
    await wait("window.setupTest && document.querySelector('#question')");
    await click("#question");
    await send("Input.insertText", { text: "What should I consider?" });
    await click("[data-deck-id]");
    await evaluate(`
      window.modeNodes = [...document.querySelectorAll('.mode-btn')];
      window.startNode = document.querySelector('#start-draw');
      window.activations = [];
      for (const button of modeNodes) button.addEventListener('click', event => {
        activations.push({ trusted: event.isTrusted, mode: button.dataset.selectionMode });
      });
    `);
    const baseline = await evaluate("setupTest.calls");
    assert.deepEqual(baseline, { cache: 0, draw: 0, routes: [] });
    const checkEffects = async () => {
      assert.deepEqual(await evaluate("setupTest.calls"), baseline, "mode-only activation must not cache, draw or navigate");
      assert.equal(await evaluate("location.pathname"), "/new");
      assert.equal(await evaluate("modeNodes.every(b => b === document.querySelector('[data-selection-mode=\"' + b.dataset.selectionMode + '\"]')) && startNode === document.querySelector('#start-draw')"), true);
    };
    for (const input of ["pointer", "Enter", "Space"]) {
      for (const mode of ["choose", "random"]) {
        // Cover valid Choose as well as the incomplete state. Use the real gallery.
        if (await evaluate("setupTest.draft.selectionMode") !== mode) await click(selector(mode));
        assert.equal(await evaluate("startNode.disabled"), mode === "choose");
        if (mode === "choose") {
          for (const id of ["three", "one", "two"]) await click(`[data-choose-card-id="${id}"]`);
        }
        assert.equal(await evaluate("startNode.disabled"), false);
        assert.equal(await evaluate("startNode.textContent"), mode === "choose" ? "Start reading" : "Draw cards");
        for (const target of [mode, mode === "choose" ? "random" : "choose"]) {
          const before = await evaluate("activations.length");
          if (input === "pointer") await click(selector(target));
          else {
            // Move focus with a real Tab/Shift+Tab from the other native button.
            await evaluate(`document.querySelector(${JSON.stringify(selector(target === "choose" ? "random" : "choose"))}).focus()`);
            await key("Tab", target === "random");
            assert.equal(await evaluate("document.activeElement.dataset.selectionMode"), target);
            await key(input);
          }
          const result = await evaluate(`({ count: activations.length, last: activations.at(-1),
            focus: document.activeElement.dataset.selectionMode,
            pressed: modeNodes.map(b => b.getAttribute('aria-pressed')),
            ids: setupTest.draft.chosenCardIds })`);
          const diagnostic = JSON.stringify({ width, input, mode, target, result });
          assert.equal(result.count, before + 1, diagnostic);
          assert.deepEqual(result.last, { trusted: true, mode: target }, diagnostic);
          assert.equal(result.focus, target, diagnostic);
          assert.deepEqual(result.pressed, target === "random" ? ["true", "false"] : ["false", "true"], diagnostic);
          assert.deepEqual(result.ids, target === mode && mode === "choose" ? ["three", "one", "two"] : [], diagnostic);
          await checkEffects();
          activations++;
        }
        // End each input/mode case in Random so the next Choose starts incomplete.
        await click(selector("random"));
      }
    }
    for (const mode of ["random", "choose"]) {
      await click(selector(mode));
      if (mode === "choose") {
        assert.equal(await evaluate("startNode.disabled"), true);
        for (const id of ["three", "one", "two"]) await click(`[data-choose-card-id="${id}"]`);
      }
      assert.equal(await evaluate("startNode.disabled"), false);
      for (const focusMode of ["random", "choose"]) {
        await evaluate(`document.querySelector(${JSON.stringify(selector(focusMode === "choose" ? "random" : "choose"))}).focus()`);
        await key("Tab", focusMode === "random");
        await evaluate("document.querySelector('.setup-mode-group').scrollIntoView({ block: 'center' })");
        await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
        const geometry = await evaluate(`(() => {
          const rect = el => { const r = el.getBoundingClientRect(); return {
            left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
          const style = el => { const s = getComputedStyle(el); return {
            background: s.backgroundColor, image: s.backgroundImage, decoration: s.textDecorationLine,
            outlineWidth: parseFloat(s.outlineWidth), outlineStyle: s.outlineStyle, outlineColor: s.outlineColor }; };
          const fits = el => {
            const range = document.createRange(); range.selectNodeContents(el);
            const r = el.getBoundingClientRect();
            return [...range.getClientRects()].every(t => t.left >= r.left && t.right <= r.right);
          };
          const group = document.querySelector('.setup-mode-group');
          return { viewport: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth,
            group: rect(group), role: group.getAttribute('role'), label: group.getAttribute('aria-label'),
            buttons: modeNodes.map(b => ({ rect: rect(b), style: style(b), fits: fits(b),
              overflow: b.scrollWidth > b.clientWidth, type: b.type, tag: b.tagName,
              pressed: b.getAttribute('aria-pressed'), selected: b.classList.contains('selected'),
              focusVisible: b.matches(':focus-visible') })),
            cta: { rect: rect(startNode), style: style(startNode), fits: fits(startNode),
              insideGroup: group.contains(startNode), tag: startNode.tagName, type: startNode.type } };
        })()`);
        const diagnostic = JSON.stringify({ width, mode, focusMode, geometry });
        const { buttons, group, cta } = geometry;
        assert.equal(geometry.overflow, false, diagnostic);
        assert.equal(geometry.role, "group");
        assert.equal(geometry.label, "Card selection mode");
        for (const b of buttons) {
          assert.equal(b.tag, "BUTTON");
          assert.equal(b.type, "button");
          assert.equal(b.overflow, false, diagnostic);
          assert.ok(b.fits && b.rect.width > 0 && b.rect.height > 0, diagnostic);
          assert.ok(b.rect.left >= group.left && b.rect.right <= group.right, diagnostic);
          assert.ok(b.rect.top >= group.top && b.rect.bottom <= group.bottom, diagnostic);
          assert.ok(b.rect.left >= 0 && b.rect.right <= width && b.rect.top >= 0 && b.rect.bottom <= 1000, diagnostic);
        }
        assert.ok(buttons[0].rect.right <= buttons[1].rect.left, diagnostic);
        assert.ok(buttons[0].rect.top < buttons[1].rect.bottom && buttons[1].rect.top < buttons[0].rect.bottom, diagnostic);
        const selected = buttons[mode === "random" ? 0 : 1];
        const other = buttons[mode === "random" ? 1 : 0];
        assert.equal(selected.pressed, "true");
        assert.equal(selected.selected, true);
        assert.equal(other.pressed, "false");
        assert.equal(other.selected, false);
        // A non-color cue and surface difference must follow the pressed state.
        assert.notEqual(selected.style.decoration, other.style.decoration, diagnostic);
        assert.notEqual(selected.style.background, other.style.background, diagnostic);
        const focused = buttons[focusMode === "random" ? 0 : 1];
        assert.equal(focused.focusVisible, true, diagnostic);
        assert.ok(focused.style.outlineWidth > 0 && !["none", "hidden"].includes(focused.style.outlineStyle), diagnostic);
        assert.notEqual(focused.style.outlineColor, "rgba(0, 0, 0, 0)", diagnostic);
        assert.notEqual(focused.style.outlineColor, focused.style.background, diagnostic);
        assert.ok(focused.rect.left - focused.style.outlineWidth >= 0
          && focused.rect.right + focused.style.outlineWidth <= width
          && focused.rect.top - focused.style.outlineWidth >= 0
          && focused.rect.bottom + focused.style.outlineWidth <= 1000, diagnostic);
        assert.equal(cta.insideGroup, false);
        assert.equal(cta.tag, "BUTTON");
        assert.equal(cta.type, "button");
        assert.ok(cta.fits && cta.rect.width > 0 && cta.rect.left >= 0 && cta.rect.right <= width, diagnostic);
        const selectorGap = buttons[1].rect.left - buttons[0].rect.right;
        assert.ok(cta.rect.top - group.bottom > selectorGap, diagnostic);
        assert.notEqual(cta.style.image, selected.style.image, diagnostic);
        await checkEffects();
        layouts++;
      }
    }
  }
  console.log(`Setup browser regression passed: ${activations} trusted activations, ${layouts} layouts (1366/390/320).`);
}, [
  ["WebSocket close", () => ws?.close()],
  ["owned Chrome termination", async () => {
    if (chrome && !launchError && chrome.exitCode === null && chrome.signalCode === null) {
      const exited = once(chrome, "exit");
      chrome.kill("SIGTERM");
      if (!await Promise.race([exited.then(() => true), sleep(3000).then(() => false)])) {
        chrome.kill("SIGKILL");
        assert.ok(await Promise.race([exited.then(() => true), sleep(3000).then(() => false)]), "owned Chrome exits");
      }
    }
  }],
  ["server connections close", () => server.closeAllConnections()],
  ["server close", () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))],
  ["Chrome profile removal", async () => {
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }],
]);
