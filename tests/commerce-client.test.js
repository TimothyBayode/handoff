import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevicePairing, hireAgent, revokeDevice } from '../frontend/src/commerce.ts';

function mockWindow(t, value) {
  const previous = globalThis.window;
  globalThis.window = value;
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
}

function mockStorage(t) {
  const data = new Map();
  const previous = globalThis.sessionStorage;
  globalThis.sessionStorage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previous;
  });
}

test('a hosted bot hire signs in with payments, then approves and completes the Pi payment', async t => {
  const requests = [];
  const scopes = [];
  let payment;
  const json = (status, body) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  });
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    requests.push({ path, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body });
    if (path === '/api/commerce/config') return json(200, { authEnabled: true, checkoutEnabled: true, activationReady: false, sandbox: false, network: 'Pi Network', price: null });
    if (path === '/api/commerce/auth/pi') return json(200, { account: { id: 'account-1', username: 'pioneer' }, csrf: 'csrf-1', token: 'a'.repeat(64), expires: Date.now() + 3_600_000 });
    if (path === '/api/commerce/session') return json(200, { account: { id: 'account-1', username: 'pioneer' }, csrf: 'csrf-1', expires: Date.now() + 3_600_000 });
    if (path === '/api/commerce/intents') return json(201, { id: 'intent-1', agent: 'follow-up-desk', amount: 1.25, memo: 'Handoff Follow-up Desk / 30-day access', metadata: { relay_intent: 'intent-1', agent: 'follow-up-desk' } });
    if (path === '/api/commerce/payments/pay-1/approve') return json(200, { paymentId: 'pay-1', state: 'approved' });
    if (path === '/api/commerce/payments/pay-1/complete') return json(200, { entitlement: { id: 'entitlement-1', agent: 'follow-up-desk' } });
    return json(404, { code: 'NOT_FOUND', error: 'missing' });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  mockWindow(t, {
    parent: {},
    Pi: {
      init() {},
      async authenticate(requested) {
        scopes.push(...requested);
        return { accessToken: 'fake-pi-token' };
      },
      createPayment(value, callbacks) {
        payment = value;
        callbacks.onReadyForServerApproval('pay-1');
        queueMicrotask(() => callbacks.onReadyForServerCompletion('pay-1', 'b'.repeat(64)));
      },
    },
  });

  const result = await hireAgent('follow-up-desk', () => {});
  assert.equal(result.entitlement.agent, 'follow-up-desk');
  assert.deepEqual(scopes, ['username', 'payments']);
  assert.equal(payment.amount, 1.25);
  assert.equal(payment.memo, 'Handoff Follow-up Desk / 30-day access');
  assert.equal(payment.metadata.agent, 'follow-up-desk');
  const approve = requests.find(request => request.path.endsWith('/approve'));
  assert.equal(approve.headers['X-Handoff-CSRF'], 'csrf-1');
  const complete = requests.find(request => request.path.endsWith('/complete'));
  assert.equal(complete.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.equal(JSON.parse(complete.body).txid, 'b'.repeat(64));
});

test('device pairing and revocation use the signed-in session CSRF token', async t => {
  const requests = [];
  const json = (status, body) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  });
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    requests.push({ path, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body });
    if (path === '/api/commerce/devices/pairing') return json(201, { code: 'ABCD-EFGH-JKLM-NPQR', expiresAt: 1_800_000_000_000 });
    if (path === '/api/commerce/devices/device-1/revoke') return json(200, { ok: true });
    return json(404, { code: 'NOT_FOUND', error: 'missing' });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  globalThis.sessionStorage.setItem('handoff.commerce.csrf', 'csrf-1');

  const pairing = await createDevicePairing('recap-desk');
  assert.deepEqual(pairing, { code: 'ABCD-EFGH-JKLM-NPQR', expiresAt: 1_800_000_000_000 });
  await revokeDevice('device-1');
  assert.equal(requests[0].path, '/api/commerce/devices/pairing');
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].headers['X-Handoff-CSRF'], 'csrf-1');
  assert.equal(JSON.parse(requests[0].body).agent, 'recap-desk');
  assert.equal(requests[1].path, '/api/commerce/devices/device-1/revoke');
  assert.equal(requests[1].headers['X-Handoff-CSRF'], 'csrf-1');
  assert.deepEqual(JSON.parse(requests[1].body), {});
});

test('device pairing refuses to send without a stored CSRF token', async t => {
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('should not request'); };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  await assert.rejects(createDevicePairing('recap-desk'), /Reload and sign in again/);
  assert.equal(called, false);
});
