import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { buildPages, resolveEdge, validateBase } from './build-pages.mjs';
import { moduleDependencies } from './runtime-modules.mjs';
test('module graph parses code rather than comments or strings and rejects unsupported edges', () => {
  assert.deepEqual(moduleDependencies(`// import 'ghost';\nconst s="import('ghost')"; export {x} from './a.js'; import('./b.js');`), ['./a.js', './b.js']);
  assert.throws(() => moduleDependencies('import(name)'));
  assert.throws(() => moduleDependencies(String.raw`import './a\x2ejs'`));
  for (const edge of ['../secret', '%2e%2e/secret', 'https://external/x', '//external/x', './a?x']) assert.throws(() => resolveEdge(edge, 'index.html'));
  assert.equal(resolveEdge('./a.svg#icon', 'index.html'), 'a.svg');
  assert.throws(() => validateBase('/../'));
});
test('artifact contains runtime only, structured base and exact declared shell files', async () => {
  const parent = await mkdtemp(`${tmpdir()}/pages-build-`);
  const { shell, output } = await buildPages({ output: `${parent}/artifact` });
  assert.ok(shell.includes('/card-reading-recorder/deployment.js'));
  assert.ok(shell.includes('/card-reading-recorder/design/styles.css'));
  for (const path of shell) await readFile(`${output}/${path.replace('/card-reading-recorder/', '') || 'index.html'}`);
  assert.match(await readFile(`${output}/index.html`, 'utf8'), /<base href="\/card-reading-recorder\/">/);
  assert.equal(await readFile(`${output}/.nojekyll`, 'utf8'), '');
  await assert.rejects(readFile(`${output}/app-core.test.js`));
  await assert.rejects(buildPages({ output }));
});
