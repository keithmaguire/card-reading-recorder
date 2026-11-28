import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { request } from 'node:http';
import { createStaticServer } from './serve-static.mjs';

test('static host serves catalog/assets and SPA deep links but no API or HTML data fallback', async () => {
  const root = await mkdtemp(join(tmpdir(), 'card-reader-static-test-'));
  const server = createStaticServer(root);
  try {
    await mkdir(join(root, 'decks'));
    await writeFile(join(root, 'index.html'), '<h1>App shell</h1>');
    await writeFile(join(root, 'decks/catalog.json'), '[]');
    await writeFile(join(root, 'app.js'), 'export const app = true;');
    await writeFile(join(root, 'decks/extensionless'), 'A static asset');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const route of ['/', '/new', '/practice', '/history', '/reading/saved-id']) {
      const response = await fetch(origin + route);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.equal(await response.text(), '<h1>App shell</h1>');
    }
    const catalog = await fetch(`${origin}/decks/catalog.json`);
    assert.equal(catalog.headers.get('content-type'), 'application/json');
    assert.equal(catalog.headers.get('cache-control'), 'no-cache');
    assert.deepEqual(await catalog.json(), []);
    assert.match((await fetch(`${origin}/app.js`)).headers.get('content-type'), /javascript/);
    assert.equal(await (await fetch(`${origin}/decks/extensionless`)).text(), 'A static asset');
    for (const route of ['/api', '/api/decks', '/missing.json', '/missing.js', '/decks/missing.png', '/decks/custom/missing', '/icons/missing']) {
      for (const method of ['GET', 'HEAD']) {
        const response = await fetch(origin + route, { method });
        assert.equal(response.status, 404, `${method} ${route}`);
        assert.doesNotMatch(await response.text(), /App shell/);
      }
    }
    assert.equal((await fetch(`${origin}/decks/catalog.json`, { method: 'HEAD' })).status, 200);
    assert.equal((await fetch(`${origin}/decks/catalog.json`, { method: 'POST' })).status, 405);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});


test('HTTP rejects decoded traversal before namespaces, base and fallback', async () => {
  const root = await mkdtemp(join(tmpdir(), 'static-traversal-'));
  try {
    await mkdir(join(root, 'api'));
    await mkdir(join(root, 'decks'));
    await writeFile(join(root, 'index.html'), 'shell');
    await writeFile(join(root, 'api/private.json'), 'secret');
    await writeFile(join(root, 'decks/private'), 'private deck');
    for (const options of [{}, { base: '/repo/', strict: true }]) {
      const server = createStaticServer(root, options);
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      try {
        const base = options.base || '/';
        const routes = ['x%2f..%2fapi/private.json', 'x%2f..%2fdecks/private',
          'x%2f..%2freading/private', '%2e%2e%2foutside.json'];
        if (options.base) routes.push('../api/private.json');
        for (const route of routes) for (const method of ['GET', 'HEAD']) {
          const result = await new Promise((resolve, reject) => {
            const req = request({ host: '127.0.0.1', port: server.address().port,
              path: base + route, method, agent: false }, res => {
              let body = '';
              res.on('data', chunk => { body += chunk; });
              res.on('end', () => resolve({ status: res.statusCode, body }));
            });
            req.on('error', reject); req.end();
          });
          assert.equal(result.status, 404, method + ' ' + base + route);
          assert.equal(result.body, method === 'HEAD' ? '' : 'Not found');
        }
      } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
      }
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
