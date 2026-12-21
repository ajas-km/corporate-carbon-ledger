import assert from 'node:assert/strict';

const origins = [
  process.env.API_INTERNAL_URL || 'http://127.0.0.1:5000',
  process.env.WEB_ORIGIN || 'http://127.0.0.1:3000',
];

for (const origin of origins) {
  const url = new URL('/api/v1/health', origin);
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, url.href);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.data.database, 'connected');
  assert.ok(body.meta.requestId);
  assert.equal(response.headers.get('x-request-id'), body.meta.requestId);
  console.log(url.href, 'connected');
}
