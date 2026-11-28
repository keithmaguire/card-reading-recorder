import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import { moduleDependencies } from './runtime-modules.mjs';

export function allowedImport(specifier) {
  return isBuiltin(specifier) || specifier.startsWith('./') || specifier.startsWith('../');
}
async function sources(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) result.push(...await sources(path));
    else if (/\.(m?js)$/.test(entry.name) && !entry.name.includes('.test.')) result.push(path);
  }
  return result;
}
test('dependency policy rejects npm and URL imports', () => {
  for (const value of ['some-package', '@scope/package', 'https://example.invalid/x.js', '/absolute.js']) assert.equal(allowedImport(value), false);
  for (const value of ['node:fs', './local.js', '../local.js']) assert.equal(allowedImport(value), true);
});
test('runtime/tooling have no package dependencies or non-native imports', async () => {
  const manifest = JSON.parse(await readFile('package.json', 'utf8'));
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) assert.deepEqual(Object.keys(manifest[field] || {}), [], field);
  for (const path of [...await sources('scripts'), ...await sources('web')]) {
    const source = await readFile(path, 'utf8');
    for (const specifier of moduleDependencies(source, { allowExternalSpecifiers: true })) assert.ok(allowedImport(specifier), `${path}: ${specifier}`);
  }
});

 test('policy lexer ignores inert import text and checks real edges', () => {
  const inert = [
    '// import "package";', '/* export { x } from "package"; */',
    JSON.stringify('import("package")'), "'import \"package\"'",
    '`import("package")`',
  ].join('\n');
  assert.deepEqual(moduleDependencies(inert, { allowExternalSpecifiers: true }), []);
  for (const specifier of ['node:fs', 'fs', './local.js', '../local.js', 'package', '@scope/package', 'https://example.invalid/x.js', '/absolute.js']) {
    for (const source of [`import ${JSON.stringify(specifier)};`, `import x from ${JSON.stringify(specifier)};`, `export { x } from ${JSON.stringify(specifier)};`, `import(${JSON.stringify(specifier)})`]) {
      const edges = moduleDependencies(source, { allowExternalSpecifiers: true });
      assert.deepEqual(edges, [specifier]);
      assert.equal(edges.every(allowedImport), ['node:fs', 'fs', './local.js', '../local.js'].includes(specifier));
    }
  }
  assert.deepEqual(moduleDependencies('`inert ${import("node:fs")}`', { allowExternalSpecifiers: true }), ['node:fs']);
  assert.throws(() => moduleDependencies('import "node:fs"'), /bare module/);
  assert.throws(() => moduleDependencies('import "package"'), /bare module/);
  for (const options of [{}, { allowExternalSpecifiers: true }]) assert.throws(() => moduleDependencies('import(name)', options), /computed dynamic/);
});
