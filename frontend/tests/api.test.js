import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { api, tokenStore, ApiError, onUnauthorized } from '../src/lib/api.js';

let originalFetch;

beforeEach(async () => {
  originalFetch = globalThis.fetch;
  tokenStore.clear();
});

afterEach(() => { globalThis.fetch = originalFetch; });

test('GET encodes query parameters and bearer token', async () => {
  tokenStore.set('test-token');
  globalThis.fetch = async (url, options) => {
    assert.match(url, /q=wireless\+mouse/);
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return Response.json({ items: [] });
  };
  assert.deepEqual(await api.get('/products', { q: 'wireless mouse', page: 2 }), { items: [] });
});

test('HTTP errors expose status and validation details', async () => {
  globalThis.fetch = async () => Response.json({ error: 'Invalid input', details: { email: 'Required' } }, { status: 422 });
  await assert.rejects(api.post('/auth/register', {}), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 422);
    assert.deepEqual(error.details, { email: 'Required' });
    return true;
  });
});

test('401 clears the token and notifies listeners', async () => {
  tokenStore.set('expired');
  let notified = false;
  const unsubscribe = onUnauthorized(() => { notified = true; });
  globalThis.fetch = async () => Response.json({ error: 'Unauthorized' }, { status: 401 });
  try { await assert.rejects(api.get('/account')); } finally { unsubscribe(); }
  assert.equal(tokenStore.get(), '');
  assert.equal(notified, true);
});

test('network failures return a useful ApiError', async () => {
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(api.get('/products'), (error) => error instanceof ApiError && error.status === 0);
});

test('request timeout is reported as 408', async () => {
  globalThis.fetch = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
  await assert.rejects(api.get('/products', {}, { timeoutMs: 5 }), (error) => error instanceof ApiError && error.status === 408);
});

test('caller abort signal reaches fetch', async () => {
  const controller = new AbortController();
  globalThis.fetch = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
  const pending = api.get('/products', {}, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending);
});
