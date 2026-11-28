import { installDeployment } from '../scripts/vm-deployment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { createReadingDraft } from './reading-draft.js';
import { createReadingStorage } from './reading-storage.js';
import { createDraftWriter } from './unfinished-draft.js';
const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, '').replace(/\nbootstrap\(\);\s*$/, '\n');
test('header resize consumes central CSS visibility, not a duplicate numeric breakpoint', () => {
  let open = true, display = 'block';
  const listeners = new Map();
  const attrs = new Map([['aria-expanded', 'true']]);
  const menu = { classList: { contains: () => open, remove() { open = false; } }, contains: () => false };
  const toggle = { addEventListener() {}, setAttribute: (key, value) => attrs.set(key, value) };
  const context = createContext({
    navigator: { onLine: true }, createReadingDraft, createReadingStorage, createDraftWriter,
    document: { getElementById: id => id === 'header-menu' ? menu : toggle, querySelectorAll: () => [], addEventListener() {} },
    window: { innerWidth: 9999, addEventListener: (type, fn) => listeners.set(type, fn) },
    getComputedStyle: () => ({ display }),
  });
  installDeployment(context);
  runInContext(source, context);
  runInContext('bindHeaderNavigation()', context);
  listeners.get('resize')();
  assert.equal(open, true, 'compact CSS wins even at an unrelated width');
  display = 'none';
  listeners.get('resize')();
  assert.equal(open, false);
  assert.equal(attrs.get('aria-expanded'), 'false');
  display = 'block';
  listeners.get('resize')();
  assert.equal(open, false, 'returning compact does not reopen stale menu');
});
