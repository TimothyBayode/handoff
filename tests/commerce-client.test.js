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


test('the comparison page client parses hosted sample comparisons', async t => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(String(url), '/api/commerce/sample');
    return new Response(JSON.stringify({
      id: 'shared-studio-sample-v1',
      title: 'Shared studio sample brief',
      today: '2026-12-17',
      basis: 'Deterministic server-side template composition.',
      comparisons: [{
        id: 'follow-up-desk', title: 'Follow-up Desk', description: 'Reminders.',
        category: 'Productivity', author: 'Handoff', price: '1.25', delivery_ms: 12,
        itemCount: 2, content: 'Invoice INV-101', report: { today: '2026-12-17' },
        quality: { passed: 3, total: 3, checks: [{ id: 'coverage', label: 'Drafted items', passed: true }] },
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  const { fetchSampleComparison } = await import('../frontend/src/commerce.ts');
  const sample = await fetchSampleComparison();
  assert.equal(sample?.title, 'Shared studio sample brief');
  assert.equal(sample?.comparisons.length, 1);
  assert.equal(sample?.comparisons[0].price, '1.25');
  assert.equal(sample?.comparisons[0].quality.passed, 3);
  assert.equal(sample?.comparisons[0].content, 'Invoice INV-101');
});

test('completed work parsing and actions use the signed-in session CSRF token', async t => {
  const requests = [];
  const deliverable = version => ({
    id: `deliverable-${version}`, entitlement_id: 'entitlement-1', agent: 'follow-up-desk',
    source: 'shared-studio-sample-v1', version, request: '', content: 'Invoice INV-101',
    quality: { passed: 3, total: 3, checks: [{ id: 'coverage', label: 'Drafted items', passed: true }] },
    delivery_ms: 8, created_at: 1_800_000_000_000,
  });
  const json = (status, body) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  });
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    requests.push({ path, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body });
    if (path === '/api/commerce/purchases') return json(200, {
      entitlements: [], pending: [], deliverables: [deliverable(1)],
    });
    if (path === '/api/commerce/deliverables/deliverable-1/reuse') return json(201, { deliverable: deliverable(2) });
    if (path === '/api/commerce/deliverables/deliverable-2/revise') return json(201, { deliverable: deliverable(3) });
    return json(404, { code: 'NOT_FOUND', error: 'missing' });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  globalThis.sessionStorage.setItem('handoff.commerce.csrf', 'csrf-1');

  const { fetchPurchases, reuseDeliverable, reviseDeliverable } = await import('../frontend/src/commerce.ts');
  const purchases = await fetchPurchases();
  assert.equal(purchases?.deliverables.length, 1);
  assert.equal(purchases?.deliverables[0].version, 1);
  assert.equal(purchases?.deliverables[0].quality.passed, 3);
  const reused = await reuseDeliverable('deliverable-1');
  assert.equal(reused.version, 2);
  const revised = await reviseDeliverable('deliverable-2', '  Shorter greeting.  ');
  assert.equal(revised.version, 3);
  const reviseRequest = requests.find(request => request.path.endsWith('/revise'));
  assert.equal(reviseRequest.method, 'POST');
  assert.equal(reviseRequest.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.deepEqual(JSON.parse(reviseRequest.body), { request: 'Shorter greeting.' });
  const reuseRequest = requests.find(request => request.path.endsWith('/reuse'));
  assert.equal(reuseRequest.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.deepEqual(JSON.parse(reuseRequest.body), {});
});

test('reuse and revision refuse invalid input or a missing session CSRF token', async t => {
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('should not request'); };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  const { reuseDeliverable, reviseDeliverable } = await import('../frontend/src/commerce.ts');
  await assert.rejects(reuseDeliverable('deliverable-1'), /Reload and sign in again/);
  await assert.rejects(reviseDeliverable('deliverable-2', 'ab'), /at least 3 characters/);
  assert.equal(called, false);
});
