import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { withCleanup } from '../web/reading-setup-cleanup.mjs';
import { generateCatalog } from './deck-catalog.mjs';
import { buildPages } from './build-pages.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function bounded(promise, label, timeout = 10000) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timeout`)), timeout);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

/** Poll a bounded asynchronous predicate; failures include the awaited condition. */
export async function waitFor(predicate, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) return value;
    await sleep(25);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

function png(color) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(120, 0);
  header.writeUInt32BE(180, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = Buffer.alloc(180 * 361);
  for (let y = 0; y < 180; y++) {
    for (let x = 0; x < 120; x++) rows.set(color, y * 361 + 1 + x * 3);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** Two deterministic decks, each with eight unique IDs, names and decodable images. */
export const fixtureDecks = ['alpha', 'beta'].map((id, deckIndex) => ({
  id,
  label: `${id === 'alpha' ? 'Alpha' : 'Beta'} Fixture`,
  cards: Array.from({ length: 8 }, (_, index) => ({
    id: String(index + 1),
    name: `${id === 'alpha' ? 'Alpha' : 'Beta'} Card ${index + 1}`,
    filename: `card-${index + 1}.png`,
    imagePath: `/decks/${id}/card-${index + 1}.png`,
    color: [40 + index * 24, 50 + deckIndex * 100, 180 - index * 15],
  })),
}));

async function createFixture(directory) {
  const web = join(directory, 'web');
  await mkdir(web);
  for (const entry of await readdir(join(root, 'web'), { withFileTypes: true })) {
    if (entry.isFile() && !entry.name.includes('.test.')) {
      await cp(join(root, 'web', entry.name), join(web, entry.name));
    } else if (entry.name === 'icons' || entry.name === 'design') {
      await cp(join(root, 'web', entry.name), join(web, entry.name), { recursive: true });
    }
  }
  for (const deck of fixtureDecks) {
    const destination = join(web, 'decks', deck.id);
    await mkdir(destination, { recursive: true });
    await writeFile(join(destination, `${deck.id}.json`), JSON.stringify({
      menuName: deck.label,
      cards: deck.cards.map(({ id, name, filename }) => ({ index: id, name, filename })),
    }));
    // Discovery requires this filename; browsers decode the PNG signature, not its extension.
    await writeFile(join(destination, 'cardback.jpg'), png([35, 40, 85]));
    for (const card of deck.cards) await writeFile(join(destination, card.filename), png(card.color));
  }
  await generateCatalog({ deckRoot: join(web, 'decks') });
}

/** Minimal dependency-free CDP client. evaluate is for DOM observations/instrumentation only. */
export class Browser {
  constructor(socket) {
    this.socket = socket;
    this.sequence = 0;
    this.pending = new Map();
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
      else pending.resolve(message.result);
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    const browser = new Browser(socket);
    try {
      await bounded(once(socket, 'open'), 'CDP connection');
      await browser.send('Runtime.enable');
      await browser.send('Page.enable');
      await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
      return browser;
    } catch (error) {
      return withCleanup(() => { throw error; }, [['CDP connection', () => browser.close()]]);
    }
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }

  wait(expression, label = expression) {
    return waitFor(() => this.evaluate(expression), label);
  }

  async targetPoint(selector) {
    const encoded = JSON.stringify(selector);
    await this.wait(`(() => { const e = document.querySelector(${encoded}); return e && e.isConnected && !e.disabled && e.getClientRects().length; })()`, `clickable ${selector}`);
    await this.evaluate(`document.querySelector(${encoded}).scrollIntoView({block:'center', behavior:'instant'})`);
    // Observe geometry and hit testing together on every sample, including the final one.
    // A tall/clipped control's geometric center need not be inside the viewport.
    let previous;
    const point = await waitFor(async () => {
      const box = await this.evaluate(`(() => {
        const e = document.querySelector(${encoded});
        if (!e || !e.isConnected || e.disabled || !e.getClientRects().length) return null;
        const r = e.getBoundingClientRect();
        const left = Math.max(0, r.left), top = Math.max(0, r.top);
        const right = Math.min(innerWidth, r.right), bottom = Math.min(innerHeight, r.bottom);
        if (!(right > left && bottom > top)) return null;
        const x = (left + right) / 2, y = (top + bottom) / 2;
        return {x, y, left, top, right, bottom, hit: e.contains(document.elementFromPoint(x, y))};
      })()`);
      assert.ok(box, `Visible input target: ${selector}`);
      assert.ok(box.hit, `Unobscured input target: ${selector}`);
      const stable = previous && ['left', 'top', 'right', 'bottom'].every(key => Math.abs(box[key] - previous[key]) < 0.1);
      previous = box;
      return stable && { x: box.x, y: box.y };
    }, `stable ${selector}`);
    return point;
  }

  async click(selector) {
    const point = await this.targetPoint(selector);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }

  /** Native input only; no synthetic DOM events or focus changes. */
  async press(key, { shift = false } = {}) {
    const keys = {
      Tab: { code: 'Tab', windowsVirtualKeyCode: 9 },
      Enter: { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
      Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
      Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
    };
    assert.ok(keys[key], `Supported native key: ${key}`);
    const { text, ...data } = { key, ...keys[key], modifiers: shift ? 8 : 0 };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...data, ...(text ? { text, unmodifiedText: text } : {}) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...data });
  }

  async insertText(text) {
    if (text) await this.send('Input.insertText', { text });
  }

  /** Bounded traversal follows actual tab order, including backwards traversal. */
  async tabTo(selector, { shift = false, limit = 80 } = {}) {
    const expression = `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e === document.activeElement && e.isConnected && !e.disabled && e.getClientRects().length > 0; })()`;
    for (let step = 0; step <= limit; step++) {
      if (await this.evaluate(expression)) return;
      if (step === limit) break;
      await this.press('Tab', { shift });
      await this.evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
    }
    throw new Error(`Native ${shift ? 'Shift+Tab' : 'Tab'} did not reach ${selector} within ${limit} steps`);
  }

  async tap(selector) {
    const { x, y } = await this.targetPoint(selector);
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async replaceText(text) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2, windowsVirtualKeyCode: 65 });
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.insertText(text);
  }

  async fill(selector, text) {
    await this.click(selector);
    await this.replaceText(text);
    await this.wait(`document.querySelector(${JSON.stringify(selector)})?.value === ${JSON.stringify(text)}`, `filled ${selector}`);
  }

  close() {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error('Browser closed'));
    }
    this.pending.clear();
    this.socket.close();
  }
}

// Only children returned by this fixture's launch function may be stopped.
export async function stopOwnedProcess(child, { graceMs = 2000, killMs = 2000 } = {}) {
  if (!child || child.pid == null || child.exitCode !== null || child.signalCode !== null) return;
  const signalAndWait = (signal, timeout) => new Promise((resolve, reject) => {
    let timer;
    const finish = (exited) => {
      clearTimeout(timer);
      child.removeListener('exit', onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    child.on('exit', onExit);
    timer = setTimeout(() => finish(false), timeout);
    try {
      child.kill(signal);
      if (child.exitCode !== null || child.signalCode !== null) finish(true);
    } catch (error) {
      clearTimeout(timer);
      child.removeListener('exit', onExit);
      reject(error);
    }
  });
  if (await signalAndWait('SIGTERM', graceMs)) return;
  if (await signalAndWait('SIGKILL', killMs)) return;
  throw new Error(`Owned process ${child.pid} did not exit after SIGTERM and SIGKILL`);
}

/** Share one bounded termination attempt, including its failure, with early stop and cleanup. */
export function createOwnedServerStop(child, options) {
  let stopping;
  return () => stopping ??= Promise.resolve().then(() => stopOwnedProcess(child, options));
}

/** Bounded retries only for removal of this fixture's private temporary directory. */
export async function removeFixtureDirectory(directory, { remove = rm, retries = 5, delayMs = 100, wait = sleep } = {}) {
  const transient = new Set(['EBUSY', 'ENOTEMPTY', 'EPERM', 'EMFILE', 'ENFILE']);
  for (let attempt = 0; ; attempt++) {
    try {
      await remove(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!transient.has(error.code) || attempt >= retries) throw error;
      await wait(delayMs * (attempt + 1));
    }
  }
}

/** Shared by the real fixture and deterministic lifecycle tests; acquires nothing on import. */
export function withFixtureCleanup(run, owned, {
  stopProcess = stopOwnedProcess,
  removeDirectory = removeFixtureDirectory,
  reportLogs = (logs) => console.error(`Owned runtime logs:\n${logs}`),
} = {}) {
  return withCleanup(async () => {
    try {
      return await run();
    } catch (error) {
      // Diagnostics must never replace or mutate a thrown value (including primitives).
      try { reportLogs(owned.logs); } catch { /* Keep the original failure. */ }
      throw error;
    }
  }, [
    ['browser connection', () => owned.browser?.close()],
    ['Chrome process', () => stopProcess(owned.chrome)],
    ['fixture server', () => owned.stopServer ? owned.stopServer() : stopProcess(owned.server)],
    ['private fixture directory', () => removeDirectory(owned.directory)],
  ]);
}

export function waitForBuild(build, { timeout = 60000, stopProcess = stopOwnedProcess } = {}) {
  return withCleanup(async () => {
    const [code] = await bounded(once(build, 'exit'), 'Go build', timeout);
    assert.equal(code, 0, 'Go fixture server build');
  }, [['Go build process', () => stopProcess(build)]]);
}

/** Build and serve only a private /tmp runtime; always dispose owned processes/profile/files. */
export async function withBrowserFixture(journey, { staticOnly = false, pages = false } = {}) {
  if (pages) staticOnly = true;
  const base = pages ? '/card-reading-recorder/' : '/';
  const directory = await mkdtemp('/tmp/card-reader-chrome-');
  const owned = { directory, logs: '' };
  const launch = (command, args, options = {}) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
    child.stdout.on('data', (data) => { owned.logs = (owned.logs + data).slice(-16000); });
    child.stderr.on('data', (data) => { owned.logs = (owned.logs + data).slice(-16000); });
    child.on('error', (error) => { owned.logs = (owned.logs + error.message).slice(-16000); });
    return child;
  };
  return withFixtureCleanup(async () => {
    await createFixture(directory);
    if (pages) await buildPages({ root: join(directory, 'web'), output: join(directory, 'artifact'), base });
    if (!staticOnly) {
      const build = launch('go', ['build', '-p', '1', '-o', join(directory, 'server'), './cmd/server'], {
        cwd: root, env: { ...process.env, GOMAXPROCS: '2' },
      });
      await waitForBuild(build);
    }
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    owned.server = staticOnly
      ? launch(process.execPath, [join(root, 'scripts/serve-static.mjs')], { cwd: directory, env: { ...process.env, ADDR: `127.0.0.1:${port}`, ...(pages ? { WEB_ROOT: join(directory, 'artifact'), WEB_BASE: base, STATIC_404: '1' } : {}) } })
      : launch(join(directory, 'server'), [], { cwd: directory, env: { ...process.env, ADDR: `127.0.0.1:${port}` } });
    owned.stopServer = createOwnedServerStop(owned.server);
    await waitFor(async () => {
      try { return (await fetch(`${origin}${base}decks/catalog.json`, { signal: AbortSignal.timeout(500) })).ok; } catch { return false; }
    }, 'fixture server');
    const profile = join(directory, 'chrome-profile');
    owned.chrome = launch('/usr/bin/google-chrome', [
      '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-networking',
      '--disable-component-update', '--disable-sync', '--no-first-run', '--no-default-browser-check',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ]);
    const debugPort = await waitFor(async () => {
      try { return Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { return false; }
    }, 'Chrome debugging port');
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
    owned.browser = await Browser.connect(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
    owned.browser.requestedUrls = [];
    owned.browser.socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'Network.requestWillBeSent') owned.browser.requestedUrls.push(message.params.request.url);
    });
    await owned.browser.send('Network.enable');
    await owned.browser.send('Page.navigate', { url: origin + base });
    await owned.browser.wait('Boolean(document.querySelector("#tile-new"))', 'application bootstrap');
    await journey(owned.browser, { origin, base, decks: fixtureDecks, stopServer: owned.stopServer, fixtureDirectory: directory });
  }, owned);
}
