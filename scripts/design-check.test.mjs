import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { designErrors, dependencies, inlineViolations } from './design-check.mjs';
import { checkBrand } from './design-brand.mjs';
import { portableStyles } from '../web/design/portable.js';
test('portable CSS relocation is byte-identical to original export style', async () => {
  const original = await readFile(new URL('./fixtures/original-portable.css', import.meta.url), 'utf8');
  assert.equal(portableStyles, original);
});
test('share separator zero margin outranks the later generic separator rule', async () => {
  const css = await readFile('web/design/styles.css', 'utf8');
  assert.match(css, /\.separator\.share-zero-margin\s*\{\s*margin:\s*0;/);
  assert.match(css, /\.separator\s*\{[^}]*margin:\s*1rem/s);
});
test('ownership parser catches literals and rejects arbitrary custom-property writes', () => {
  for (const source of ['<p style="color:red">', "<p style='margin:0'>", 'el.style.animationDelay = "80ms"', 'el.style.setProperty("--color", "red")']) assert.ok(inlineViolations(source).length);
  for (const expression of ['style="--draw-card-count:${count}"', 'el.style.setProperty("--entrance-index", String(i));', 'container.style.setProperty(options.widthVar, `${layout.itemWidth}px`);', 'container.style.setProperty(options.overlapVar, `${layout.overlap}px`);', 'container.style.setProperty(options.gapVar, `${layout.gap}px`);']) {
    for (const path of ['', 'features/nested.js', 'app.js', 'app-ui.js']) assert.ok(inlineViolations(`function unrelated() { ${expression} }`, path).length);
  }
  assert.deepEqual(dependencies('@import "nested.css"; a{background:url(../icons/a.svg)}', '/design/styles.css'), ['/design/nested.css', '/icons/a.svg']);
});
test('reviewed real producers are allowed only in their unchanged source context', async () => {
  for (const path of ['app.js', 'app-ui.js']) {
    const source = await readFile(`web/${path}`, 'utf8');
    assert.deepEqual(inlineViolations(source, path), []);
    assert.ok(inlineViolations(source, `features/${path}`).length);
    assert.ok(inlineViolations(`function unrelated() {\n${source}\n}`, path).length);
    assert.ok(inlineViolations(source + '\nfunction unrelated() { el.style.setProperty("--entrance-index", String(i)); }', path).length);
  }
});
test('brand regions fail closed and checks never rewrite valid or malformed HTML', async () => {
  const root = await mkdtemp(join(tmpdir(), 'brand-regions-'));
  try {
    await cp('web', join(root, 'web'), { recursive: true });
    const index = join(root, 'web/index.html');
    const original = await readFile(index, 'utf8');
    assert.deepEqual(await checkBrand(root), []);
    assert.equal(await readFile(index, 'utf8'), original);
    const regions = [/<title>[^<]*<\/title>/, /<meta name="theme-color" content="[^"]*">/, /<h1>[^<]*<\/h1>/, /<p class="eyebrow">[^<]*<\/p>/, /<p class="subtitle">[^<]*<\/p>/];
    for (const region of regions) {
      for (const replacement of ['', '$&$&']) {
        const malformed = original.replace(region, replacement);
        await writeFile(index, malformed);
        await assert.rejects(checkBrand(root), /Unrecognized generated brand region/);
        assert.equal(await readFile(index, 'utf8'), malformed);
      }
    }
    for (const duplicate of ['<title data-extra="yes">Copy</title>', '<META content="#ffffff" NAME=theme-color>', '<h1 class="extra">Copy</h1>', "<p id='copy' class='extra eyebrow'>Copy</p>", '<p data-copy="yes" class=subtitle>Copy</p>']) {
      const mixed = original + duplicate;
      await writeFile(index, mixed);
      await assert.rejects(checkBrand(root), /Unrecognized generated brand region/);
      assert.equal(await readFile(index, 'utf8'), mixed);
    }
    const reordered = original.replace(/<meta name="theme-color" content="[^"]*">/, '<meta content="#ffffff" name="theme-color">');
    await writeFile(index, reordered);
    await assert.rejects(checkBrand(root), /Unrecognized generated brand region/);
    assert.equal(await readFile(index, 'utf8'), reordered);
    const stale = original.replace(/<meta name="theme-color" content="[^"]*">/, '<meta name="theme-color" content="#ffffff">');
    await writeFile(index, stale);
    assert.ok((await checkBrand(root)).includes('web/index.html'));
    assert.equal(await readFile(index, 'utf8'), stale);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('literal dynamic graph dependencies and nested application ownership use real files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'design-nested-'));
  try {
    await cp('web', join(root, 'web'), { recursive: true });
    const app = join(root, 'web/app.js');
    await writeFile(app, (await readFile(app, 'utf8')) + '\nimport("./design/new.js");\nimport "./features/nested.js";');
    await mkdir(join(root, 'web/features'));
    const nested = join(root, 'web/features/nested.js');
    await writeFile(nested, 'el.style.setProperty("--entrance-index", String(i));');
    await writeFile(join(root, 'web/design/new.js'), 'export const fixture = true;');
    let errors = await designErrors(root);
    assert.ok(errors.includes('Not precached: /design/new.js'));
    assert.ok(errors.includes('Not precached: /features/nested.js'));
    const sw = join(root, 'web/sw.js');
    await writeFile(sw, (await readFile(sw, 'utf8')).replace('const SHELL_FILES = [', 'const SHELL_FILES = ["/design/new.js", "/features/nested.js",'));
    assert.ok((await designErrors(root)).includes('Inline presentation: features/nested.js'));
    await writeFile(nested, 'const stray = `<p style="margin:0">`;');
    errors = await designErrors(root);
    assert.ok(errors.includes('Inline presentation: features/nested.js'));
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('real resource graph and brand check reject private-fixture mutations without rewriting', async () => {
  const root = await mkdtemp(join(tmpdir(), 'design-guard-'));
  try {
    await cp('web', join(root, 'web'), { recursive: true });
    assert.deepEqual(await designErrors(root), []);
    await checkBrand(root, false);
    assert.deepEqual(await checkBrand(root), []);
    await checkBrand(root, false);
    assert.deepEqual(await checkBrand(root), []);
    const app = join(root, 'web/app.js');
    await writeFile(app, (await readFile(app, 'utf8')) + '\nimport "./design/new.js";\nconst stray = `<p style="color:red">`;\nconst policy = { maxItemWidth: 99 };');
    await writeFile(join(root, 'web/design/new.js'), 'export const fixture = true;');
    const mutated = await designErrors(root);
    assert.ok(mutated.includes('Not precached: /design/new.js'));
    assert.ok(mutated.includes('Inline presentation: app.js'));
    assert.ok(mutated.includes('Noncentral layout policy: app.js'));
    const forwarding = await readFile(join(root, 'web/styles.css'), 'utf8');
    await writeFile(join(root, 'web/styles.css'), 'body {color:red}');
    assert.ok((await designErrors(root)).includes('Noncentral stylesheet: styles.css'));
    await writeFile(join(root, 'web/styles.css'), forwarding);
    const css = join(root, 'web/design/styles.css');
    await writeFile(css, (await readFile(css, 'utf8')) + '\n@import "missing.css";');
    await writeFile(join(root, 'web/design/missing.css'), 'a{background:url("/icons/new.svg")}');
    await writeFile(join(root, 'web/icons/new.svg'), '<svg/>');
    const errors = await designErrors(root);
    assert.ok(errors.includes('Not precached: /design/missing.css'));
    assert.ok(errors.includes('Not precached: /icons/new.svg'));
    const icon = join(root, 'web/icons/icon-192.svg');
    await writeFile(icon, 'drift');
    const index = join(root, 'web/index.html');
    await writeFile(index, (await readFile(index, 'utf8')).replace('#0e0b09', '#ffffff'));
    assert.ok((await designErrors(root)).includes('Brand drift: web/icons/icon-192.svg'));
    assert.ok((await designErrors(root)).includes('Brand drift: web/index.html'));
    assert.equal(await readFile(icon, 'utf8'), 'drift');
  } finally { await rm(root, { recursive: true, force: true }); }
});
