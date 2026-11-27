import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, lstat, readlink, rm, symlink, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { discoverDecks, generateCatalog, humanizeDeckLabel } from './deck-catalog.mjs';

const script = fileURLToPath(new URL('./deck-catalog.mjs', import.meta.url));
async function fixture(t) {
  const temporary = await mkdtemp(path.join(tmpdir(), 'deck-catalog-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = path.join(temporary, 'decks');
  await mkdir(root);
  return { root, temporary, output: path.join(root, 'catalog.json') };
}
async function deck(root, id, manifest = [{ filename: 'one.jpg' }]) {
  const directory = path.join(root, id);
  await mkdir(directory);
  await writeFile(path.join(directory, `${id}.json`), JSON.stringify(manifest));
  await writeFile(path.join(directory, 'cardback.jpg'), 'private cardback fixture');
  await writeFile(path.join(directory, 'one.jpg'), 'private card fixture');
  return directory;
}
// Include bytes and mtimes: a check may not rewrite even identical content.
async function snapshot(root) {
  const result = [];
  for (const name of (await readdir(root)).sort()) {
    const filename = path.join(root, name);
    const info = await lstat(filename);
    const content = info.isSymbolicLink() ? await readlink(filename)
      : info.isDirectory() ? await snapshot(filename) : await readFile(filename, 'utf8');
    result.push([filename, info.mtimeMs, content]);
  }
  return result;
}
function cli(args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 10000 });
}

test('sorted custom catalog matches discovery shape, both manifest forms, and fallback labels', async t => {
  const { root, output } = await fixture(t);
  await deck(root, 'z-custom', { menuName: 'UI chooses this name', cards: [{ filename: 'one.jpg' }] });
  await deck(root, 'a--deck');
  await mkdir(path.join(root, 'unrelated'));
  await writeFile(path.join(root, 'unrelated', 'notes.txt'), 'not a deck');
  await writeFile(path.join(root, 'ignored-file'), 'not a directory');
  await symlink(path.join(root, 'unrelated'), path.join(root, 'unrelated-link'));
  await symlink(path.join(root, 'absent'), path.join(root, 'broken-unrelated-link'));
  const definitions = await generateCatalog({ deckRoot: root });
  assert.deepEqual(definitions, ['a--deck', 'z-custom'].map(id => ({
    id, label: humanizeDeckLabel(id), manifestPath: `/decks/${id}/${id}.json`,
    basePath: `/decks/${id}`, cardback: `/decks/${id}/cardback.jpg`,
  })));
  assert.equal(definitions[0].label, 'A  Deck');
  assert.equal(definitions[1].label, 'Z Custom');
  assert.equal(humanizeDeckLabel(''), 'Untitled Deck');
  const first = await readFile(output, 'utf8');
  await generateCatalog({ deckRoot: root });
  assert.equal(await readFile(output, 'utf8'), first);
  const before = await snapshot(root);
  await generateCatalog({ deckRoot: root, check: true });
  assert.deepEqual(await snapshot(root), before);
});

test('CLI check detects missing output and added/removed decks without writing any files', async t => {
  const { root, output } = await fixture(t);
  await deck(root, 'custom');
  let before = await snapshot(root);
  let result = cli(['--root', root, '--check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /cannot read catalog.*run node scripts\/deck-catalog.mjs/s);
  assert.deepEqual(await snapshot(root), before);
  assert.equal(cli(['--root', root]).status, 0);
  assert.equal(cli(['--root', root, '--check']).status, 0);
  const added = await deck(root, 'added');
  before = await snapshot(root);
  result = cli(['--check', '--root', root]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stale catalog.*regenerate/s);
  assert.deepEqual(await snapshot(root), before);
  await generateCatalog({ deckRoot: root });
  await rm(added, { recursive: true });
  before = await snapshot(root);
  await assert.rejects(generateCatalog({ deckRoot: root, check: true }), /stale catalog/);
  assert.deepEqual(await snapshot(root), before);
  await writeFile(output, 'not JSON');
  before = await snapshot(root);
  await assert.rejects(generateCatalog({ deckRoot: root, check: true }), /stale catalog/);
  assert.deepEqual(await snapshot(root), before);
});

test('empty root produces an explicit empty catalog and custom output is supported', async t => {
  const { root, temporary } = await fixture(t);
  const output = path.join(temporary, 'published.json');
  assert.equal(cli(['--root', root, '--output', output]).status, 0);
  assert.equal(await readFile(output, 'utf8'), '[]\n');
  assert.equal(cli(['--root', root, '--output', output, '--check']).status, 0);
  assert.deepEqual(await readdir(root), []);
});

test('incomplete deck-like directories fail with the missing asset path', async t => {
  for (const missing of ['partial.json', 'cardback.jpg', 'one.jpg']) {
    await t.test(missing, async t => {
      const { root } = await fixture(t);
      const directory = await deck(root, 'partial');
      await unlink(path.join(directory, missing));
      await assert.rejects(discoverDecks(root), error => error.message.includes(missing) && /required deck file unavailable/.test(error.message));
    });
  }
});

test('malformed JSON and unsupported manifest shapes fail without replacing output', async t => {
  for (const invalid of ['{', 'null', '{}', '{"cards":{}}', '"cards"']) {
    await t.test(invalid, async t => {
      const { root, output } = await fixture(t);
      const directory = await deck(root, 'invalid');
      await generateCatalog({ deckRoot: root });
      await writeFile(path.join(directory, 'invalid.json'), invalid);
      const before = await snapshot(root);
      await assert.rejects(generateCatalog({ deckRoot: root }), /invalid.json: (invalid JSON|expected an array)/);
      await assert.rejects(generateCatalog({ deckRoot: root, check: true }), /invalid.json/);
      assert.deepEqual(await snapshot(root), before);
      assert.ok((await readFile(output, 'utf8')).includes('invalid'));
    });
  }
});

test('unsafe and absent card filenames are rejected before path access', async t => {
  const unsafe = ['', ' ', '.', '..', '../one.jpg', '/one.jpg', 'sub/one.jpg', 'C:one.jpg', 'one.jpg?x', 'one.jpg#x', 'one%2f.jpg', 'sub\\one.jpg', 'one\u0000.jpg', 'one\n.jpg', 'one\u007f.jpg', 'one\u0085.jpg', 'one.jpg ', ' one.jpg', null, 7];
  for (const filename of unsafe) {
    await t.test(JSON.stringify(filename), async t => {
      const { root } = await fixture(t);
      await deck(root, 'unsafe', [{ filename }]);
      await assert.rejects(discoverDecks(root), /unsafe.json: cards\[0\].filename: unsafe filename/);
    });
  }
  for (const card of [null, {}, 'one.jpg']) {
    const { root } = await fixture(t);
    await deck(root, 'absent', [card]);
    await assert.rejects(discoverDecks(root), /unsafe filename/);
  }
});

test('unsafe deck identifiers cannot become URL paths', async t => {
  const { root } = await fixture(t);
  await deck(root, 'bad?deck');
  await assert.rejects(discoverDecks(root), /unsafe filename/);
});

test('manifest, cardback and card symlinks cannot escape their deck', async t => {
  for (const asset of ['linked.json', 'cardback.jpg', 'one.jpg']) {
    await t.test(asset, async t => {
      const { root, temporary } = await fixture(t);
      const directory = await deck(root, 'linked');
      const outside = path.join(temporary, 'outside');
      await writeFile(outside, asset.endsWith('.json') ? '[]' : 'outside asset');
      await unlink(path.join(directory, asset));
      await symlink(outside, path.join(directory, asset));
      await assert.rejects(discoverDecks(root), /symlink escapes the deck directory/);
    });
  }
});

test('deck-directory symlinks fail and internal regular-file symlinks are safe', async t => {
  const { root, temporary } = await fixture(t);
  const directory = await deck(root, 'internal');
  await unlink(path.join(directory, 'one.jpg'));
  await symlink('cardback.jpg', path.join(directory, 'one.jpg'));
  assert.equal((await discoverDecks(root)).length, 1);
  const external = await deck(temporary, 'external');
  await symlink(external, path.join(root, 'external'));
  await assert.rejects(discoverDecks(root), /symlinked deck directories/);
});

test('directories cannot stand in for card assets; check leaves valid catalog untouched', async t => {
  const { root } = await fixture(t);
  const directory = await deck(root, 'invalid');
  await generateCatalog({ deckRoot: root });
  await unlink(path.join(directory, 'one.jpg'));
  await mkdir(path.join(directory, 'one.jpg'));
  const before = await snapshot(root);
  await assert.rejects(generateCatalog({ deckRoot: root, check: true }), /one.jpg:.*not a regular file/);
  assert.deepEqual(await snapshot(root), before);
});

test('CLI rejects unknown options and missing option values', () => {
  for (const args of [['--unknown'], ['--root'], ['--output', '--check']]) {
    const result = cli(args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown argument|requires a path/);
  }
});
