import test from 'node:test';
import assert from 'node:assert/strict';
import { startupRead } from '../src/lib/startup.ts';

const render = 'https://carbon-ledger-api-mwwx.onrender.com';
let version = 0;
async function config(hosted, api) {
  const previous = process.env;
  process.env = { ...previous, VERCEL: hosted ? '1' : '', VERCEL_ENV: '', API_INTERNAL_URL: api };
  try {
    return (await import('../next.config.mjs?test=' + ++version)).default;
  } finally {
    process.env = previous;
  }
}

test('local and hosted builds choose the correct UI and API', async () => {
  for (const hosted of [false, true]) {
    const settings = await config(hosted, hosted ? render : '');
    assert.equal(settings.env.HOSTED_DEMO, String(hosted));
    assert.deepEqual(await settings.rewrites(), [{
      source: '/api/v1/:path*', destination: (hosted ? render : 'http://127.0.0.1:5000') + '/api/v1/:path*',
    }]);
  }
});

test('hosted builds reject missing, local, unexpected or malformed origins', async () => {
  for (const url of ['', 'http://127.0.0.1:5000', 'https://localhost', 'https://example.org',
    render + '/', render + '/api/v1', render + '?x', render.replace('://', '://user@')]) {
    await assert.rejects(config(true, url), /API_INTERNAL_URL/);
  }
});

test('startup retries temporary responses and network failures, then returns 401 immediately', async t => {
  const replies = [new Response(null, { status: 503 }), new Response('starting', {
    headers: { 'content-type': 'text/html' },
  }), new Error('offline'), new Response(null, { status: 401 })];
  t.mock.method(globalThis, 'setTimeout', fn => queueMicrotask(fn));
  const request = t.mock.method(globalThis, 'fetch', async () => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  assert.equal((await startupRead('auth/me')).status, 401);
  assert.equal(request.mock.callCount(), 4);
  for (const { arguments: [url, options] } of request.mock.calls) {
    assert.equal(url, '/api/v1/auth/me');
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.cache, 'no-store');
  }
});

test('persistent unavailability stops after nine health checks', async t => {
  t.mock.method(globalThis, 'setTimeout', fn => queueMicrotask(fn));
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  assert.equal((await startupRead('health')).status, 503);
  assert.equal(request.mock.callCount(), 9);
});

test('leaving the page cancels pending retries', async t => {
  const controller = new AbortController();
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 502 }));
  const pending = startupRead('health', controller.signal);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(request.mock.callCount(), 1);
});
