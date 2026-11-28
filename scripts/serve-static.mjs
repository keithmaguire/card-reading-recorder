import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};

// Optional local static host: no application API or runtime deck discovery.
export function createStaticHandler(webRoot = path.resolve('web'), { base = '/', strict = false, cacheControl = 'no-cache' } = {}) {
  const root = path.resolve(webRoot);
  return async (request, response) => {
    response.setHeader('Cache-Control', cacheControl);
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    try {
      const requested = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      // Reject decoded traversal before base checks, reserved namespaces or SPA fallback.
      if (requested.split('/').some(segment => segment === '.' || segment === '..')) throw new Error('Not found');
      if (!requested.startsWith(base)) throw new Error('Not found');
      const pathname = '/' + requested.slice(base.length);
      if (pathname === '/api' || pathname.startsWith('/api/') || pathname.includes('\0') || pathname.includes('\\')) throw new Error('Not found');
      let filename = path.resolve(root, `.${pathname}`);
      if (!filename.startsWith(`${root}${path.sep}`) && filename !== root) throw new Error('Not found');
      // Route fallback only for extensionless URLs, never missing data/scripts/images.
      const assetPath = pathname.startsWith('/decks/') || pathname.startsWith('/icons/');
      if (pathname === '/' || (!strict && !assetPath && !path.extname(pathname))) filename = path.join(root, 'index.html');
      const resolvedRoot = await realpath(root);
      const resolved = await realpath(filename);
      if (!resolved.startsWith(`${resolvedRoot}${path.sep}`) || !(await stat(resolved)).isFile()) throw new Error('Not found');
      const body = await readFile(resolved);
      response.writeHead(200, {
        'Content-Type': types[path.extname(resolved)] || 'application/octet-stream',
        'Content-Length': body.length,
        'Cache-Control': cacheControl,
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (_) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  };
}

export function createStaticServer(webRoot, options) {
  return createServer(createStaticHandler(webRoot, options));
}

export function parseAddress(address) {
  const match = /^(?:\[([^\]]+)\]|([^:\[\]\s]*)):(\d+)$/.exec(address);
  if (!match || Number(match[3]) > 65535) throw new Error('ADDR must be host:port or [IPv6]:port, with port from 0 to 65535.');
  return { host: match[1] || match[2] || '127.0.0.1', port: Number(match[3]) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { host, port } = parseAddress(process.env.ADDR || '127.0.0.1:8080');
  const server = createStaticServer(process.env.WEB_ROOT || path.resolve('web'), { base: process.env.WEB_BASE || '/', strict: process.env.STATIC_404 === '1' });
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  const shutdown = () => {
    server.close();
    server.closeIdleConnections();
    const timer = setTimeout(() => server.closeAllConnections(), 2000);
    timer.unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  server.listen(port, host, () => console.log(`Static app listening on http://${host.includes(':') ? `[${host}]` : host}:${server.address().port}`));
}
