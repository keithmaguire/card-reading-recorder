import test from 'node:test';
import assert from 'node:assert/strict';
import { createStaticServer } from './serve-static.mjs';
test('repository static host has no clean-route fallback', async () => {
  const server = createStaticServer('web', { base: '/card-reading-recorder/', strict: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const [path, status] of [['/card-reading-recorder/', 200], ['/card-reading-recorder/history', 404], ['/history', 404], ['/card-reading-recorder/missing.js', 404]]) assert.equal((await fetch(origin + path)).status, status);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
