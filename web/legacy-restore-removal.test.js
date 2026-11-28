import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

 test('restore controls and module are absent from runtime and deployment graph', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /readingImporter|createReadingImportController|import-readings|import-preview|confirm-import|Restore legacy JSON|type="file"/);
  for (const path of ['./reading-import.js', './reading-import.test.js', '../scripts/reading-import-journey.mjs']) assert.equal(existsSync(new URL(path, import.meta.url)), false);
  for (const path of ['./sw.js', '../scripts/pages-artifact-journey.mjs', '../scripts/quality-gates.mjs', '../package.json']) assert.doesNotMatch(readFileSync(new URL(path, import.meta.url), 'utf8'), /reading-import/);
  for (const id of ['default-deck', 'default-count', 'save-defaults', 'clear-cache', 'share-archive']) assert.ok(app.includes(`id="${id}"`));
});
