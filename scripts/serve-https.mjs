import { createServer } from 'node:https';
import { createSecureContext } from 'node:tls';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lstat, mkdir, mkdtemp, readFile, chmod, link, unlink, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createStaticHandler } from './serve-static.mjs';

const execute = promisify(execFile);
const repo = fileURLToPath(new URL('../', import.meta.url));
async function exists(filename) {
  try { await lstat(filename); return true; } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

// Hard-link publication is exclusive: never overwrite an existing file, even in a race.
export async function ensureDevCertificate(certPath, keyPath, { generate = true, openssl = 'openssl' } = {}) {
  certPath = path.resolve(certPath);
  keyPath = path.resolve(keyPath);
  if (certPath === keyPath) throw new Error('Certificate and private key must have different paths.');
  const certExists = await exists(certPath);
  const keyExists = await exists(keyPath);
  if (certExists && keyExists) return;
  if (certExists || keyExists) throw new Error('Incomplete certificate pair; supply both --cert and --key. Existing files were not changed.');
  if (!generate) throw new Error('Custom certificate files are missing; supply existing --cert and --key files.');
  await mkdir(path.dirname(certPath), { recursive: true, mode: 0o700 });
  await mkdir(path.dirname(keyPath), { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(path.join(path.dirname(keyPath), '.generate-'));
  let publishedKey = false;
  try {
    try {
      await execute(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-days', '365', '-nodes',
        '-keyout', path.join(temporary, 'key'), '-out', path.join(temporary, 'cert'), '-subj', '/CN=localhost',
        '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1,IP:0.0.0.0'], { timeout: 15000, maxBuffer: 1024 * 1024 });
    } catch (error) {
      throw new Error('OpenSSL is required for automatic local certificates and must support -addext. Install OpenSSL or supply existing --cert and --key files.', { cause: error });
    }
    await chmod(path.join(temporary, 'key'), 0o600);
    await link(path.join(temporary, 'key'), keyPath);
    publishedKey = true;
    await link(path.join(temporary, 'cert'), certPath);
  } catch (error) {
    if (publishedKey) await unlink(keyPath);
    throw error;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function createHttpsServer({ webRoot = path.join(repo, 'web'), cert = path.join(repo, '.local-https/localhost-cert.pem'), key = path.join(repo, '.local-https/localhost-key.pem'), generate = true, ...staticOptions } = {}) {
  await ensureDevCertificate(cert, key, { generate });
  let credentials;
  try {
    credentials = { cert: await readFile(cert), key: await readFile(key) };
    createSecureContext(credentials);
  } catch (error) {
    throw new Error('Cannot load TLS certificate/private key. Check --cert and --key contain a valid matching PEM pair (unencrypted key).', { cause: error });
  }
  return createServer(credentials, createStaticHandler(webRoot, { ...staticOptions, cacheControl: 'no-store' }));
}

export async function main(args = process.argv.slice(2)) {
  const { values } = parseArgs({ args, options: {
    host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '8334' },
    'web-dir': { type: 'string', default: 'web' }, cert: { type: 'string' }, key: { type: 'string' },
  } });
  if (Boolean(values.cert) !== Boolean(values.key)) throw new Error('Supply both --cert and --key.');
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be an integer from 0 to 65535.');
  const server = await createHttpsServer({ webRoot: path.resolve(repo, values['web-dir']),
    ...(values.cert ? { cert: path.resolve(repo, values.cert), key: path.resolve(repo, values.key), generate: false } : {}) });
  const sockets = new Set();
  const trackSocket = socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  };
  server.on('connection', trackSocket); // Includes TCP clients that never begin TLS.
  let draining = false;
  let timer;
  const cleanup = () => {
    clearTimeout(timer);
    process.removeListener('SIGINT', shutdown);
    process.removeListener('SIGTERM', shutdown);
    server.removeListener('connection', trackSocket);
  };
  server.once('close', cleanup);
  const shutdown = () => {
    if (draining) return;
    draining = true;
    timer = setTimeout(() => {
      server.closeAllConnections();
      for (const socket of sockets) socket.destroy();
    }, 2000);
    timer.unref();
    server.close();
    server.closeIdleConnections();
  };
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  server.listen(port, values.host, () => {
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    console.log(`HTTPS listening on https://${values.host}:${server.address().port} (self-signed certificates are not automatically trusted)`);
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
