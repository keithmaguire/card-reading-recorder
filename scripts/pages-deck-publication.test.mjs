import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, symlink, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from './build-pages.mjs';

async function fixture(t, object = false) {
  const parent = await mkdtemp(join(tmpdir(), 'pages-deck-publication-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, 'web'), output = join(parent, 'output');
  async function put(path, bytes) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), bytes);
  }
  const deck = { id: 'public', label: 'Public', basePath: '/decks/public', manifestPath: '/decks/public/cards.json', cardback: '/decks/public/cardback.jpg' };
  const cards = [{ filename: 'one.jpg' }];
  await put('index.html', '<base href="/"><link href="manifest.webmanifest">');
  await put('manifest.webmanifest', '{"icons":[]}');
  for (const path of ['sw.js', 'worker-config.js', 'icons/cancelled-svgrepo-com.svg']) await put(path, '');
  await put('decks/catalog.json', JSON.stringify([deck]));
  await put('decks/public/cards.json', JSON.stringify(object ? { cards } : cards));
  await put('decks/public/cardback.jpg', Buffer.from([1, 2, 255]));
  await put('decks/public/one.jpg', Buffer.from([3, 4, 254]));
  return { root, output, parent, put, deck };
}
async function tree(root, prefix = '') {
  const paths = [];
  for (const item of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = prefix + item.name;
    paths.push(...(item.isDirectory() ? await tree(root, path + '/') : [path]));
  }
  return paths.sort();
}
for (const object of [false, true]) test(`only published bytes copied (object manifest: ${object})`, async t => {
  const f = await fixture(t, object);
  for (const path of ['decks/unpublished/unpublished.json', 'decks/public/.env', 'decks/public/backup.txt', 'decks/public/debug.log', 'decks/public/export/private.json']) await f.put(path, 'private fixture');
  const before = await readFile(join(f.root, 'decks/catalog.json'));
  await buildPages(f);
  assert.deepEqual(await tree(join(f.output, 'decks')), ['catalog.json', 'public/cardback.jpg', 'public/cards.json', 'public/one.jpg']);
  for (const path of ['public/cards.json', 'public/cardback.jpg', 'public/one.jpg']) assert.deepEqual(await readFile(join(f.output, 'decks', path)), await readFile(join(f.root, 'decks', path)));
  assert.deepEqual(await readFile(join(f.root, 'decks/catalog.json')), before);
  const [published] = JSON.parse(await readFile(join(f.output, 'decks/catalog.json')));
  assert.equal(published.basePath, '/card-reading-recorder/decks/public');
  assert.match(await readFile(join(f.output, 'deployment-config.js'), 'utf8'), /ROOT_DECK_IDS = \["public"\]/);
});
test('canonical source root may itself be a symlink', async t => {
  const f = await fixture(t);
  const alias = join(f.parent, 'source-alias');
  await symlink(f.root, alias);
  await buildPages({ ...f, root: alias });
  assert.deepEqual(await readFile(join(f.output, 'decks/public/one.jpg')), Buffer.from([3, 4, 254]));
});

const graphAttacks = {
  directPrivateDeck: async f => {
    await f.put('decks/private/secret.txt', 'private fixture');
    return 'decks/private/secret.txt';
  },
  fileAliasPrivateDeck: async f => {
    await f.put('decks/private/secret.txt', 'private fixture');
    await symlink(join(f.root, 'decks/private/secret.txt'), join(f.root, 'alias.txt'));
    return 'alias.txt';
  },
  directoryAliasDeck: async f => {
    await f.put('decks/private/secret.txt', 'private fixture');
    await symlink(join(f.root, 'decks'), join(f.root, 'alias'));
    return 'alias/private/secret.txt';
  },
  fileAliasOutside: async f => {
    await writeFile(join(f.parent, 'secret.txt'), 'private fixture');
    await symlink(join(f.parent, 'secret.txt'), join(f.root, 'alias.txt'));
    return 'alias.txt';
  },
  directoryAliasOutside: async f => {
    await mkdir(join(f.parent, 'outside'));
    await writeFile(join(f.parent, 'outside/secret.txt'), 'private fixture');
    await symlink(join(f.parent, 'outside'), join(f.root, 'alias'));
    return 'alias/secret.txt';
  },
  danglingFileAlias: async f => {
    await symlink(join(f.root, 'missing.txt'), join(f.root, 'alias.txt'));
    return 'alias.txt';
  },
  danglingDirectoryAlias: async f => {
    await symlink(join(f.root, 'missing'), join(f.root, 'alias'));
    return 'alias/secret.txt';
  },
};
for (const [name, attack] of Object.entries(graphAttacks)) test(`reject graph ${name} before creating output`, async t => {
  const f = await fixture(t);
  const edge = await attack(f);
  await f.put('index.html', `<base href="/"><link href="manifest.webmanifest"><img src="${edge}">`);
  await assert.rejects(buildPages(f), name.startsWith('dangling') ? { code: 'ENOENT' } : /Deck assets must be owned|Unsafe runtime graph target/);
  await assert.rejects(access(f.output), { code: 'ENOENT' });
});

const attacks = {
  traversal: f => { f.deck.manifestPath = '/decks/public/../private.json'; },
  encoded: f => { f.deck.cardback = '/decks/public/%2e%2e/private'; },
  external: f => { f.deck.cardback = 'https://example.invalid/x'; },
  root: f => { f.deck.cardback = '/private'; },
  wrongDeck: f => { f.deck.cardback = '/decks/other/cardback.jpg'; },
  cardTraversal: f => f.put('decks/public/cards.json', '[{"filename":"../private"}]'),
  cardEncoded: f => f.put('decks/public/cards.json', '[{"filename":"%2e%2e"}]'),
  missing: f => { f.deck.cardback = '/decks/public/missing.jpg'; },
  symlink: async f => {
    await writeFile(join(f.parent, 'outside'), 'private fixture');
    await symlink(join(f.parent, 'outside'), join(f.root, 'decks/public/link.jpg'));
    f.deck.cardback = '/decks/public/link.jpg';
  },
  cardSymlink: async f => {
    await writeFile(join(f.parent, 'outside'), 'private fixture');
    await symlink(join(f.parent, 'outside'), join(f.root, 'decks/public/link.jpg'));
    await f.put('decks/public/cards.json', '[{"filename":"link.jpg"}]');
  },
  directorySymlink: async f => {
    await mkdir(join(f.parent, 'elsewhere'));
    await symlink(join(f.parent, 'elsewhere'), join(f.root, 'decks/alias'));
    Object.assign(f.deck, { id: 'alias', basePath: '/decks/alias', manifestPath: '/decks/alias/cards.json', cardback: '/decks/alias/cardback.jpg' });
  },
  manifestSymlink: async f => {
    await writeFile(join(f.parent, 'outside'), '[]');
    await symlink(join(f.parent, 'outside'), join(f.root, 'decks/public/link.json'));
    f.deck.manifestPath = '/decks/public/link.json';
  },
};
for (const [name, attack] of Object.entries(attacks)) test(`reject ${name} before creating output`, async t => {
  const f = await fixture(t);
  await attack(f);
  await f.put('decks/catalog.json', JSON.stringify([f.deck]));
  await assert.rejects(buildPages(f));
  await assert.rejects(access(f.output));
});
