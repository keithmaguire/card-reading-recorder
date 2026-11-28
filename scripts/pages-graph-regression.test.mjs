import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { buildPages } from './build-pages.mjs';
import { moduleDependencies } from './runtime-modules.mjs';
async function fixture(extra = '') {
  const dir = await mkdtemp(`${tmpdir()}/pages-graph-`);
  const root = dir + '/source';
  const files = { 'index.html': `<base href="/"><link href="manifest.webmanifest"><link href="style.css"><script src="main.js" type="module"></script>${extra}`, 'main.js': `export {x} from './child.js';`, 'child.js': 'export const x=1;', 'style.css': '@import "second.css"; .x {background:url("icon.svg#x")}', 'second.css': '', 'icon.svg': '<svg/>', 'manifest.webmanifest': '{"icons":[{"src":"icon.svg"}]}', 'sw.js': '', 'worker-config.js': '', 'icons/cancelled-svgrepo-com.svg': '<svg/>', 'decks/catalog.json': '[]', 'unexpected.test.js': '', 'dependency.js': '' };
  for (const [p, data] of Object.entries(files)) { await mkdir(root + '/' + p.split('/').slice(0,-1).join('/'), {recursive:true}); await writeFile(root + '/' + p, data); }
  return {root, output: dir + '/artifact'};
}
test('independent exact closure excludes unrelated files', async () => {
  const options = await fixture();
  const {shell} = await buildPages({...options, base:'/repo/'});
  assert.deepEqual(shell, ['','child.js','icon.svg','icons/cancelled-svgrepo-com.svg','main.js','manifest.webmanifest','second.css','style.css','sw.js','worker-config.js'].map(p=>'/repo/'+p).sort());
  assert.deepEqual((await readdir(options.output)).sort(), ['.nojekyll', 'child.js', 'decks', 'deployment-config.js', 'icon.svg', 'icons', 'index.html', 'main.js', 'manifest.webmanifest', 'second.css', 'style.css', 'sw.js', 'worker-config.js'].sort());
});
test('build fails closed on unsupported inline modules and whitespace CSS and missing targets', async () => {
  for (const [file, source] of [['index.html','<script type="module">import "./missing.js";</script>'], ['style.css','a { background:url("missing image.png") }'], ['style.css','@import "missing.css";'], ['main.js',"import './missing.js';"], ['main.js',"import 'dependency.js';"]]) {
    const options = await fixture(); await writeFile(options.root+'/'+file, source);
    await assert.rejects(buildPages(options));
  }
});
test('production build rejects missing HTML attributes across valid spellings', async () => {
  for (const extra of [
    '<script type="module" src=missing.js></script>',
    '<script type="module" src = "missing.js"></script>',
    "<link HREF\t=\n'missing.css'>",
    '<img src = missing.svg>',
  ]) {
    const options = await fixture(extra);
    await assert.rejects(buildPages(options), {code: 'ENOENT'});
    await assert.rejects(readdir(options.output), {code: 'ENOENT'});
  }
});
test('production build rejects ambiguous or unsupported HTML runtime attributes', async () => {
  for (const extra of ['<img src="icon.svg" SRC="missing.svg">', '<img src="missing&#46;svg">', '<img src=>', '<img srcset="missing.svg 2x">', '<source SRCSET=missing.svg>', '<button onclick="import(\'./missing.js\')">', '<body ONLOAD=missing()>']) {
    const options = await fixture(extra);
    await assert.rejects(buildPages(options), /Unsupported .*HTML/);
    await assert.rejects(readdir(options.output), {code: 'ENOENT'});
  }
});
test('production build rejects CSS escapes rather than silently dropping edges', async () => {
  for (const source of [
    String.raw`a {background:url(missing\ image.png)}`,
    String.raw`a {background:url("missing\ image.png")}`,
    String.raw`@import "missing\ sheet.css";`,
    String.raw`a {background:u\72l(missing.png)}`,
  ]) {
    const options = await fixture();
    await writeFile(options.root + '/style.css', source);
    await assert.rejects(buildPages(options), /Unsupported CSS escape syntax/);
    await assert.rejects(readdir(options.output), {code: 'ENOENT'});
  }
});
test('supported HTML attribute forms and CSS URLs preserve exact closure', async () => {
  const options = await fixture('<img title="a > b" SRC = icon.svg>');
  await writeFile(options.root + '/main.js', '');
  await writeFile(options.root + '/index.html', `<base href="/"><link href = manifest.webmanifest><link HREF\t=\n'style.css'><script type="module" SRC = main.js></script><img title="a > b" SRC = icon.svg>`);
  await writeFile(options.root + '/style.css', `@import url( second.css ); a {background: url( 'icon.svg#x' )}`);
  const {shell} = await buildPages({...options, base:'/repo/'});
  assert.deepEqual(shell, ['','icon.svg','icons/cancelled-svgrepo-com.svg','main.js','manifest.webmanifest','second.css','style.css','sw.js','worker-config.js'].map(p=>'/repo/'+p).sort());
});
test('production parser rejects computed, escaped and bare imports across supported clauses', () => {
  for (const code of ["import(name)", "import(`./a.js`)", "import('./a.js' + suffix)", String.raw`import './a\x2ejs'`, "import 'dependency.js';", "export * from 'dependency.js';", "import('dependency.js')"]) assert.throws(()=>moduleDependencies(code), code);
  assert.deepEqual(moduleDependencies(`/* import './ghost.js' */ const x = "import('./ghost.js')"; import './a.js'; export * from './b.js'; import('./c.js');`), ['./a.js','./b.js','./c.js']);
});
