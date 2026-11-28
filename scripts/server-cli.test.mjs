import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, connect } from 'node:net';
import { parseAddress } from './serve-static.mjs';
import { ensureDevCertificate } from './serve-https.mjs';
import { request } from 'node:https';

function tlsGet(hostname, port, path = '/', method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request({ hostname, port, path, method, rejectUnauthorized: false, agent: false }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.setTimeout(2000, () => req.destroy(new Error('TLS timeout')));
    req.on('error', reject);
    req.end();
  });
}

test('spawned HTTPS CLI honors explicit TLS/webroot/address flags and releases ports on signals', { timeout: 30000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'https-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cert = join(root, 'cert.pem'), key = join(root, 'key.pem');
  await ensureDevCertificate(cert, key);
  await writeFile(join(root, 'index.html'), 'owned TLS shell');
  const hosts = ['127.0.0.1'];
  const probe = createServer();
  try { probe.listen(0, '::1'); await once(probe, 'listening'); hosts.push('::1'); }
  catch (error) {
    if (!['EAFNOSUPPORT', 'EADDRNOTAVAIL'].includes(error.code)) throw error;
    t.diagnostic(`ENV: IPv6 unavailable: ${error.code}`);
  } finally { if (probe.listening) await new Promise(resolve => probe.close(resolve)); }
  for (const host of hosts) for (const signal of ['SIGINT', 'SIGTERM']) {
    const process = await launch(t, {}, ['scripts/serve-https.mjs', '--cert', cert, '--key', key, '--host', host, '--port', '0', '--web-dir', root]);
    await until(() => /HTTPS listening/.test(process.output()));
    const port = Number(process.output().match(/:(\d+) \(self-signed/)[1]);
    assert.deepEqual(await tlsGet(host, port, '/reading/private'), { status: 200, body: 'owned TLS shell' });
    assert.deepEqual(await tlsGet(host, port, '/', 'HEAD'), { status: 200, body: '' });
    assert.equal((await tlsGet(host, port, '/api/decks')).status, 404);
    const raw = connect({ host, port });
    t.after(() => raw.destroy());
    await once(raw, 'connect');
    // No TLS handshake: HTTPS closeAllConnections alone cannot reap this socket.
    await new Promise(resolve => setTimeout(resolve, 50));
    const started = Date.now();
    process.child.kill(signal);
    await new Promise(resolve => setTimeout(resolve, 100));
    process.child.kill(signal === 'SIGINT' ? 'SIGTERM' : 'SIGINT');
    let deadline;
    try {
      assert.deepEqual(await Promise.race([process.exit, new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new Error('TLS shutdown exceeded drain bound')), 4500);
      })]), [0, null]);
    } finally { clearTimeout(deadline); }
    assert.ok(Date.now() - started < 4500);
    assert.equal(process.child.exitCode, 0);
    await assert.rejects(tlsGet(host, port), error => error.code === 'ECONNREFUSED');
  }
});

test('ADDR rejects malformed syntax and ports', () => {
  for (const address of ['localhost', '::1:80', ':', ':abc', ':65536', ':1.2', 'host: 80', '[::1]']) assert.throws(() => parseAddress(address), /ADDR/);
  assert.deepEqual(parseAddress('[::1]:123'), { host: '::1', port: 123 });
  assert.deepEqual(parseAddress(':0'), { host: '127.0.0.1', port: 0 });
});

async function launch(t, env, args = ['scripts/serve-static.mjs']) {
  const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  const exit = once(child, 'exit');
  return { child, exit, output: () => output };
}
async function until(predicate) {
  const end = Date.now() + 4000;
  while (!predicate()) { if (Date.now() > end) throw new Error('CLI readiness timeout'); await new Promise(resolve => setTimeout(resolve, 20)); }
}

test('spawned HTTP serves custom webroot, HEAD and deep routes; signals reap and release port', { timeout: 15000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'http-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'index.html'), 'owned shell');
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const process = await launch(t, { ADDR: ':0', WEB_ROOT: root });
    await until(() => /listening/.test(process.output()));
    const origin = process.output().match(/http:\/\/\S+/)[0];
    const response = await fetch(origin + '/reading/private', { signal: AbortSignal.timeout(2000) });
    assert.equal(await response.text(), 'owned shell');
    assert.equal(await (await fetch(origin, { method: 'HEAD' })).text(), '');
    process.child.kill(signal);
    assert.deepEqual(await process.exit, [0, null]);
    await assert.rejects(fetch(origin, { signal: AbortSignal.timeout(1000) }));
  }
});

test('spawned CLI startup failure is bounded and diagnostic', { timeout: 6000 }, async t => {
  const process = await launch(t, { ADDR: ':bogus' });
  const [code] = await process.exit;
  assert.equal(code, 1);
  assert.match(process.output(), /ADDR must/);
});

test('spawned IPv6 loopback where available', { timeout: 8000 }, async t => {
  const probe = createServer();
  try { probe.listen(0, '::1'); await once(probe, 'listening'); }
  catch (error) { t.skip(`ENV: IPv6 loopback unavailable: ${error.code}`); return; }
  await new Promise(resolve => probe.close(resolve));
  const process = await launch(t, { ADDR: '[::1]:0' });
  await until(() => /listening/.test(process.output()));
  const origin = process.output().match(/http:\/\/\S+/)[0];
  assert.equal((await fetch(origin)).status, 200);
  process.child.kill('SIGTERM');
  assert.deepEqual(await process.exit, [0, null]);
});
