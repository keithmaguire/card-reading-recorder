import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { gatePlan } from './quality-gates.mjs';

// Conservative textual audit, not a shell/JavaScript parser. Historical docs and
// test strings are intentionally outside this active execution-surface check.
function obsoleteCommand(source) {
  return /\b(?:go\s+(?:run|build|test|mod|get)|python(?:3(?:\.\d+)?)?\s+(?=\S)|setup-go|GOMAXPROCS)\b/.test(source)
    || /['"](?:go|python(?:3(?:\.\d+)?)?)['"]/.test(source);
}
async function files(root) {
  const result = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name === '__pycache__') continue; // ignored historical bytecode, not source
    const path = `${root}/${entry.name}`;
    if (entry.isDirectory()) result.push(...await files(path));
    else result.push(path);
  }
  return result;
}
test('migration audit detects obsolete execution forms, not ordinary prose', () => {
  for (const text of ['go test ./...', 'go build ./cmd/server', 'python3 scripts/server.py', 'command: \'go\'', 'spawn("python")', 'actions/setup-go@v5', 'GOMAXPROCS: 2']) assert.equal(obsoleteCommand(text), true, text);
  for (const text of ['Go back', 'node scripts/serve-https.mjs', 'openssl', 'const ghost = 1']) assert.equal(obsoleteCommand(text), false, text);
});
test('active runtime and automation stay Node-native without legacy sources', async () => {
  const paths = [...await files('cmd').catch(error => { if (error.code === 'ENOENT') return []; throw error; }), ...await files('scripts'), ...await files('web'), ...await files('.github/workflows')];
  for (const path of paths) {
    assert.ok(!/\.(?:go|py)$/.test(path), `obsolete active source: ${path}`);
    if ((/\.(?:m?js|yml|yaml)$/.test(path)) && !path.includes('.test.')) {
      assert.equal(obsoleteCommand(await readFile(path, 'utf8')), false, path);
    }
  }
  await assert.rejects(readFile('go.mod'), { code: 'ENOENT' });
  const manifest = JSON.parse(await readFile('package.json', 'utf8'));
  for (const script of Object.values(manifest.scripts)) assert.equal(obsoleteCommand(script), false, script);
  assert.equal(manifest.scripts['serve:https'], 'node scripts/serve-https.mjs');
  for (const step of gatePlan('deterministic')) assert.equal(step.command, process.execPath);
});
