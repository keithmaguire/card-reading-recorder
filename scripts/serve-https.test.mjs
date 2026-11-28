import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, stat, symlink, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { request } from 'node:https';
import { createHttpsServer, ensureDevCertificate, main } from './serve-https.mjs';

function get(server, route, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: server.address().port, path: route, method,
      rejectUnauthorized: false, agent: false }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.setTimeout(3000, () => req.destroy(new Error('TLS request timeout')));
    req.on('error', reject); req.end();
  });
}

test('real TLS certificate lifecycle and shared static contract', { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'node-https-test-'));
  const servers = [];
  try {
    const cert = join(root, 'tls/cert.pem'), key = join(root, 'tls/key.pem');
    await ensureDevCertificate(cert, key);
    assert.equal((await stat(key)).mode & 0o777, 0o600);
    const original = await readFile(key);
    const certificate = await readFile(cert);
    await ensureDevCertificate(cert, key, { openssl: '/nonexistent/openssl' });
    assert.deepEqual(await readFile(key), original);
    assert.deepEqual(await readFile(cert), certificate);
    assert.deepEqual((await readdir(join(root, 'tls'))).sort(), ['cert.pem', 'key.pem']);
    await assert.rejects(ensureDevCertificate(cert, join(root, 'absent')), /Incomplete/);
    assert.deepEqual(await readFile(cert), certificate);
    await assert.rejects(ensureDevCertificate(join(root, 'missing/cert'), join(root, 'missing/key'), { openssl: '/nonexistent/openssl' }), /OpenSSL.*--cert/);
    assert.deepEqual(await readdir(join(root, 'missing')), []);
    await assert.rejects(ensureDevCertificate(join(root, 'custom/cert'), join(root, 'custom/key'), { generate: false }), /Custom/);
    await writeFile(join(root, 'bad-key'), 'not a key');
    await assert.rejects(createHttpsServer({ cert, key: join(root, 'bad-key'), generate: false }), /valid matching PEM/);
    await assert.rejects(main(['--cert', cert]), /both/);
    await assert.rejects(main(['--port', 'invalid']), /--port/);
    const web = join(root, 'web');
    await mkdir(join(web, 'decks/custom'), { recursive: true });
    await mkdir(join(web, 'api'));
    const files = { 'index.html': 'private shell', 'styles.css': 'body{}', 'app.js': 'export {};',
      'decks/catalog.json': '[]', 'decks/custom/custom.json': '{"cards":[]}', 'decks/custom/cardback.jpg': 'private image', 'api/decks': 'obsolete', 'api/private.json': 'reserved secret', 'decks/private': 'private deck' };
    for (const [name, body] of Object.entries(files)) await writeFile(join(web, name), body);
    await writeFile(join(root, 'outside.json'), 'secret');
    await symlink(join(root, 'outside.json'), join(web, 'escape.json'));
    for (const options of [{}, { base: '/repo/', strict: true }]) {
      const server = await createHttpsServer({ webRoot: web, cert, key, generate: false, ...options });
      servers.push(server); server.listen(0, '127.0.0.1'); await once(server, 'listening');
      const base = options.base || '/';
      const cases = [['', 'private shell', 'text/html'], ['styles.css', 'body{}', 'text/css'], ['app.js', 'export {};', 'text/javascript'], ['decks/catalog.json?refresh=1', '[]', 'application/json'], ['decks/custom/custom.json', '{"cards":[]}', 'application/json'], ['decks/custom/cardback.jpg', 'private image', 'image/jpeg']];
      if (!options.strict) for (const route of ['new', 'practice', 'history', 'reading/r-1?from=history', 'settings']) cases.push([route, 'private shell', 'text/html']);
      for (const [route, body, mime] of cases) for (const method of ['GET', 'HEAD']) {
        const response = await get(server, base + route, method);
        assert.equal(response.status, 200, route);
        assert.equal(response.headers['content-type'].split(';')[0], mime);
        assert.equal(response.headers['cache-control'], 'no-store');
        assert.equal(response.body, method === 'HEAD' ? '' : body);
      }
      for (const route of ['x%2f..%2fapi/private.json', 'x%2f..%2fdecks/private', 'x%2f..%2freading/private', '%2e%2e%2foutside.json', 'api', 'api/', 'api/decks?refresh=1', 'missing.js', 'decks/missing', 'icons/missing', 'escape.json', '%00', '%5csecret', ...(options.strict ? ['practice'] : [])]) {
        for (const method of ['GET', 'HEAD']) assert.equal((await get(server, base + route, method)).status, 404, route);
      }
      assert.equal((await get(server, base, 'POST')).status, 405);
      if (options.base) assert.equal((await get(server, '/styles.css')).status, 404);
    }
  } finally {
    for (const server of servers) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await rm(root, { recursive: true, force: true });
  }
});
