import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
const source = (await readFile(new URL('./deployment.js', import.meta.url), 'utf8')).replace("import { BASE, ROOT_DECK_IDS } from './deployment-config.js';", "const BASE = '/card-reading-recorder/'; const ROOT_DECK_IDS = ['tarot'];").replace(/export /g, '');
test('repository routes preserve encoded IDs and images resolve only known same-origin deck paths', () => {
  const c = { URL }; runInNewContext(source + '\nthis.routePath = routePath; this.routeUrl = routeUrl;', c);
  assert.equal(c.routePath({ hash: '#/reading/a%2Fb', pathname: '/card-reading-recorder/' }), '/reading/a%2Fb');
  assert.equal(c.routeUrl('/history'), '/card-reading-recorder/#/history');
  for (const path of ['/decks/tarot/a.jpg', 'https://example.test/decks/tarot/a.jpg']) assert.equal(c.imageUrl(path, 'https://example.test'), '/card-reading-recorder/decks/tarot/a.jpg');
  for (const path of ['/decks/unknown/a.jpg', '/other/decks/tarot/a.jpg', 'https://external.test/decks/tarot/a.jpg', '/card-reading-recorder/decks/tarot/a.jpg']) assert.equal(c.imageUrl(path, 'https://example.test'), path);
});
test('repository activation cannot delete root or sibling caches', async () => {
  const deleted = []; let activation;
  const c = {
    self: { DEPLOYMENT_BASE: '/card-reading-recorder/', addEventListener(type, fn) { if (type === 'activate') activation = fn; }, clients: { claim() {} } },
    caches: { async keys() { return ['card-reader-app-shell-v30', 'card-reader-deck-assets-v2', 'app-shell-v1', 'repo-other-card-reader-app-shell-v1']; }, async delete(name) { deleted.push(name); } },
  };
  runInNewContext(await readFile(new URL('./sw.js', import.meta.url), 'utf8'), c);
  let completion; activation({ waitUntil(p) { completion = p; } }); await completion;
  assert.deepEqual(deleted, []);
});
