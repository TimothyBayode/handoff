import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';

test('the static preview serves the public catalogue and sample without a workspace API', async t => {
  const { app } = createApp();
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const health = await fetch(base + '/healthz');
  assert.deepEqual(await health.json(), { ok: true, mode: 'preview' });
  assert.match(health.headers.get('content-security-policy') ?? '', /script-src 'self'/);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  const agents = await fetch(base + '/api/commerce/agents');
  assert.equal(agents.status, 200);
  assert.equal((await agents.json()).agents.length, 4);
  const sample = await fetch(base + '/api/commerce/sample');
  assert.equal(sample.status, 200);
  const body = await sample.json();
  assert.equal(body.id, 'shared-studio-sample-v1');
  assert.equal(body.comparisons.length, 4);
  const config = await fetch(base + '/api/commerce/config');
  assert.deepEqual(await config.json(), {
    authEnabled: false, databaseReady: false, checkoutEnabled: false,
    jobsEnabled: false, aiEnabled: false, network: 'Pi Testnet', sandbox: true, price: null,
  });
  assert.deepEqual(await (await fetch(base + '/api/commerce/session')).json(), { account: null });
  for (const path of ['/api/workspace', '/api/bootstrap', '/api/activation', '/api/commerce/devices']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404, path);
    assert.equal((await response.json()).code, 'NOT_FOUND');
  }
});
