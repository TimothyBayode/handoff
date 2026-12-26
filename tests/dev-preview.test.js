import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { openEmbeddedCommerceDatabase } from '../server/commerce/embedded.js';
import { commerceConfig } from '../server/commerce/config.js';
import { createCommerceApp } from '../server/commerce/app.js';
import { createDevPreview } from '../server/commerce/dev-preview.js';

const listen = app => new Promise(resolve => {
  const server = app.listen(0, '127.0.0.1', () => resolve(server));
});

test('dev preview seeds a local account and signs in without Pi', async t => {
  const db = await openEmbeddedCommerceDatabase(':memory:');
  const config = commerceConfig({
    HANDOFF_PI_AUTH_ENABLED: '0',
    HANDOFF_PI_CHECKOUT_ENABLED: '0',
    HANDOFF_PI_NETWORK: 'Pi Testnet',
    HANDOFF_PI_SANDBOX: '1',
  });
  const preview = createDevPreview({ database: db, config });
  const summary = await preview.prepare();
  assert.deepEqual({ hires: summary.hires, pending: summary.pending, devices: summary.devices }, {
    hires: 3, pending: 1, devices: 2,
  });

  const app = express();
  const server = await listen(app);
  const base = `http://127.0.0.1:${server.address().port}`;
  config.origin = base;
  config.origins = new Set([base]);
  app.use('/api/commerce', createCommerceApp({ config, database: db, previewSession: preview.session }));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.close();
  });

  const sessionResponse = await fetch(`${base}/api/commerce/session`);
  assert.equal(sessionResponse.status, 200);
  const session = await sessionResponse.json();
  assert.equal(session.account.username, 'Preview Pioneer');
  assert.match(session.csrf, /^[a-f0-9]{48}$/);
  const setCookie = sessionResponse.headers.get('set-cookie');
  assert.match(setCookie, /^relay_commerce=[a-f0-9]{64};/);
  assert.match(setCookie, /HttpOnly/);
  const cookie = setCookie.split(';')[0];

  const purchases = await (await fetch(`${base}/api/commerce/purchases`, {
    headers: { Cookie: cookie },
  })).json();
  assert.equal(purchases.entitlements.length, 3);
  assert.equal(purchases.pending.length, 1);
  assert.equal(purchases.pending[0].agent, 'prospect-brief-desk');

  const devices = await (await fetch(`${base}/api/commerce/devices`, {
    headers: { Cookie: cookie },
  })).json();
  assert.equal(devices.devices.length, 2);
  assert.equal(devices.devices.filter(device => device.revoked_at).length, 1);

  const agents = await (await fetch(`${base}/api/commerce/agents`)).json();
  assert.equal(agents.agents.length, 4);

  const resumed = await fetch(`${base}/api/commerce/session`, { headers: { Cookie: cookie } });
  assert.deepEqual(await resumed.json(), session);
  assert.equal(resumed.headers.get('set-cookie'), null);

  // Concurrent tabs share one local preview session and cookie CSRF token.
  const [first, second] = await Promise.all([
    fetch(`${base}/api/commerce/session`),
    fetch(`${base}/api/commerce/session`),
  ]);
  const [firstBody, secondBody] = await Promise.all([first.json(), second.json()]);
  assert.deepEqual(firstBody, secondBody);
  assert.deepEqual(await fetch(`${base}/api/commerce/session`).then(response => response.json()), firstBody);

  // A stale explicit token must not block the local preview session.
  const stale = await fetch(`${base}/api/commerce/session`, {
    headers: { Authorization: `Bearer ${'f'.repeat(64)}` },
  });
  assert.equal((await stale.json()).account.username, 'Preview Pioneer');
  const staleCookie = stale.headers.get('set-cookie').split(';')[0];
  const stalePurchases = await fetch(`${base}/api/commerce/purchases`, {
    headers: { Authorization: `Bearer ${'f'.repeat(64)}`, Cookie: staleCookie },
  });
  assert.equal(stalePurchases.status, 200);
  assert.equal((await stalePurchases.json()).entitlements.length, 3);
});
