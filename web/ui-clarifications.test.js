import { installDeployment } from '../scripts/vm-deployment.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { APP_ROUTES, escapeHtml } from './app-core.js';
import { renderDeckTile } from './app-ui.js';
import { createReadingDraft } from './reading-draft.js';
import { createReadingStorage } from './reading-storage.js';
import { draftSnapshot, validateDraft, createDraftWriter } from './unfinished-draft.js';

const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, '')
  .replace(/\nbootstrap\(\);\s*$/, '\n');
function harness() {
  let click;
  const context = createContext({ APP_ROUTES, escapeHtml, renderDeckTile, createReadingDraft, createReadingStorage,
    draftSnapshot, validateDraft, createDraftWriter, setTimeout, clearTimeout,
    navigator: { onLine: true }, document: { querySelector: () => ({
      addEventListener(_type, handler) { click = handler; }, getAttribute: () => '/history',
    }) } });
  installDeployment(context);
  runInContext(source, context);
  const run = code => runInContext(code, context);
  return { run, click: () => click() };
}
test('destination labels retain exact targets and the existing Back binding', () => {
  const h = harness();
  for (const [target, label] of [['/', 'Home'], [APP_ROUTES.HISTORY, 'History'],
    [APP_ROUTES.NEW, 'Start a new reading'], [APP_ROUTES.PRACTICE, 'Reading setup']]) {
    const html = h.run(`renderBackButton(${JSON.stringify(target)})`);
    assert.ok(html.includes(`data-back="${target}"`));
    assert.ok(html.includes(`&#8592; ${label}</button>`));
    assert.doesNotMatch(html, /Go back|; Back/);
  }
  h.run('let destination; navigate = (...args) => { destination = args; }; bindBackButton();');
  h.click();
  assert.equal(h.run('JSON.stringify(destination)'), '["/history",false]');
});
test('Settings retains cache summary and editable defaults, not duplicate default summaries', () => {
  const h = harness();
  const html = h.run('renderSettings()');
  assert.match(html, /settings-summary-label">Cached decks/);
  assert.doesNotMatch(html, /settings-summary-label">Default (deck|spread)/);
  for (const id of ['default-deck', 'default-count', 'save-defaults', 'clear-cache', 'share-archive', 'import-readings']) {
    assert.ok(html.includes(`id="${id}"`));
  }
});
test('Browse selection exits Home; spread has Change deck but no redundant Back', () => {
  const h = harness();
  assert.match(h.run('renderBrowse()'), /data-back="\/"[^>]*>&#8592; Home/);
  h.run('appState.decks = [{ id: "deck", label: "Deck", cards: [] }]; appState.browse = { stage: "spread", deckId: "deck" }; renderCardGrid = () => "";');
  const html = h.run('renderBrowse()');
  assert.doesNotMatch(html, /data-back=/);
  assert.match(html, /id="browse-change-deck">Change deck/);
  h.run('appState.browse.deckId = "missing";');
  assert.match(h.run('renderBrowse()'), /data-back="\/"/);
});
