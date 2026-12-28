import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createJob,
  downloadJobExport,
  exportJob,
  fetchJob,
  fetchJobs,
  fetchPurchases,
  hireAgent,
  jobErrorCopy,
  recoverPayment,
  reviewDraft,
} from '../frontend/src/commerce.ts';
import { fetchCommerceConfig } from '../frontend/src/pi-auth.ts';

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

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
});

const now = 1_800_000_000_000;

const credit = {
  id: 'credit-1', agent: 'follow-up-desk', network: 'Pi Network',
  total: 1, used: 0, remaining: 1, created_at: now,
  amount_stroops: '12500000', memo: 'Handoff Follow-up Desk / 1 job',
  txid: 'b'.repeat(64), completed_at: now,
};

const job = {
  id: 'job-1', agent: 'follow-up-desk', name: 'invoices.csv', state: 'completed',
  report: { today: '2026-12-28', due: 1, totalStroops: 12500000, paidCount: 0, futureCount: 0, omittedDrafts: 0 },
  error_code: null, created_at: now, started_at: now, finished_at: now,
  expires_at: now + 30 * 86_400_000,
};

const draft = {
  id: 'draft-1', job_id: 'job-1', input_name: 'invoices.csv',
  item_id: 'INV-101', item_label: 'Studio North', source_row: 2,
  body: 'Hi Studio North, invoice INV-101 is due.', meta: { overdue_days: 3 },
  state: 'pending', created_at: now,
};

test('config exposes hosted jobs and AI flags without legacy activation state', async t => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(String(url), '/api/commerce/config');
    return json(200, {
      authEnabled: true, databaseReady: true, checkoutEnabled: true,
      jobsEnabled: true, aiEnabled: true, sandbox: false,
      network: 'Pi Network', price: null,
    });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  const config = await fetchCommerceConfig();
  assert.equal(config.jobsEnabled, true);
  assert.equal(config.aiEnabled, true);
  assert.equal('activationReady' in config, false);
});

test('a hosted bot hire signs in with payments, then approves and completes the Pi payment', async t => {
  const requests = [];
  const scopes = [];
  let payment;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    requests.push({ path, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body });
    if (path === '/api/commerce/config') return json(200, {
      authEnabled: true, databaseReady: true, checkoutEnabled: true,
      jobsEnabled: true, aiEnabled: true, sandbox: false,
      network: 'Pi Network', price: null,
    });
    if (path === '/api/commerce/auth/pi') return json(200, { account: { id: 'account-1', username: 'pioneer' }, csrf: 'csrf-1', token: 'a'.repeat(64), expires: now + 3_600_000 });
    if (path === '/api/commerce/session') return json(200, { account: { id: 'account-1', username: 'pioneer' }, csrf: 'csrf-1', expires: now + 3_600_000 });
    if (path === '/api/commerce/intents') return json(201, { id: 'intent-1', agent: 'follow-up-desk', amount: 1.25, memo: 'Handoff Follow-up Desk / 1 job', metadata: { relay_intent: 'intent-1', agent: 'follow-up-desk' } });
    if (path === '/api/commerce/payments/pay-1/approve') return json(200, { paymentId: 'pay-1', state: 'approved' });
    if (path === '/api/commerce/payments/pay-1/complete') return json(200, { credit });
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
  assert.equal(result.credit.id, 'credit-1');
  assert.equal(result.credit.agent, 'follow-up-desk');
  assert.equal(result.credit.remaining, 1);
  assert.deepEqual(scopes, ['username', 'payments']);
  assert.equal(payment.amount, 1.25);
  assert.equal(payment.memo, 'Handoff Follow-up Desk / 1 job');
  assert.equal(payment.metadata.agent, 'follow-up-desk');
  const approve = requests.find(request => request.path.endsWith('/approve'));
  assert.equal(approve.headers['X-Handoff-CSRF'], 'csrf-1');
  const complete = requests.find(request => request.path.endsWith('/complete'));
  assert.equal(complete.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.equal(JSON.parse(complete.body).txid, 'b'.repeat(64));
});

test('an incomplete Pi payment is recovered into its existing job credit', async t => {
  const requests = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    requests.push({ path, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body });
    if (path === '/api/commerce/config') return json(200, {
      authEnabled: true, databaseReady: true, checkoutEnabled: true,
      jobsEnabled: true, aiEnabled: true, sandbox: false,
      network: 'Pi Network', price: null,
    });
    if (path === '/api/commerce/auth/pi') return json(200, { account: { id: 'account-1', username: 'pioneer' }, csrf: 'csrf-1', token: 'a'.repeat(64), expires: now + 3_600_000 });
    if (path === '/api/commerce/session') return json(200, { account: { id: 'account-1', username: 'pioneer' }, csrf: 'csrf-1', expires: now + 3_600_000 });
    if (path === '/api/commerce/payments/pay-9/recover') return json(200, { credit });
    return json(404, { code: 'NOT_FOUND', error: 'missing' });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  mockWindow(t, {
    parent: {},
    Pi: {
      init() {},
      async authenticate(_requested, onIncompletePaymentFound) {
        onIncompletePaymentFound?.({ identifier: 'pay-9' });
        return { accessToken: 'fake-pi-token' };
      },
      createPayment() {
        throw new Error('should recover instead of starting another payment');
      },
    },
  });

  const result = await hireAgent('follow-up-desk', () => {});
  assert.equal(result.credit.id, 'credit-1');
  const recover = requests.find(request => request.path === '/api/commerce/payments/pay-9/recover');
  assert.equal(recover?.method, 'POST');
  assert.equal(recover?.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.equal(requests.some(request => request.path === '/api/commerce/intents'), false);
});

test('hosted jobs, draft review, and authenticated export download use account contracts', async t => {
  const requests = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    const method = options.method ?? 'GET';
    requests.push({ path, method, headers: options.headers ?? {}, body: options.body });
    if (path === '/api/commerce/jobs' && method === 'GET') {
      return json(200, { jobs: [{ ...job, draft_count: 2, approved_count: 1 }] });
    }
    if (path === '/api/commerce/jobs' && method === 'POST') {
      return json(201, { job, drafts: [draft], credit: { ...credit, used: 1, remaining: 0 }, replayed: false });
    }
    if (path === '/api/commerce/jobs/job-1' && method === 'GET') {
      return json(200, { job, drafts: [draft] });
    }
    if (path === '/api/commerce/jobs/job-1/drafts/draft-1' && method === 'PATCH') {
      return json(200, { draft: { ...draft, state: 'approved' } });
    }
    if (path === '/api/commerce/jobs/job-1/export' && method === 'POST') {
      return json(201, { id: 'export-1', url: '/api/commerce/jobs/job-1/exports/export-1', filename: 'export-1.txt' });
    }
    if (path === '/api/commerce/jobs/job-1/exports/export-1' && method === 'GET') {
      return new Response('Approved export text', {
        status: 200,
        headers: {
          'content-type': 'text/plain',
          'content-disposition': 'attachment; filename="follow-up-export-1.txt"',
        },
      });
    }
    return json(404, { code: 'NOT_FOUND', error: 'missing' });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  globalThis.sessionStorage.setItem('handoff.commerce.csrf', 'csrf-1');
  globalThis.sessionStorage.setItem('handoff.commerce.session', 's'.repeat(64));

  const jobs = await fetchJobs();
  assert.equal(jobs?.length, 1);
  assert.equal(jobs?.[0].draft_count, 2);
  assert.equal(jobs?.[0].approved_count, 1);

  const detail = await fetchJob('job-1');
  assert.equal(detail.job.id, 'job-1');
  assert.equal(detail.drafts[0].item_id, 'INV-101');

  const created = await createJob({
    agent: 'follow-up-desk', name: 'invoices.csv', content: 'invoice_id,customer,amount_pi,due_date,status',
    idempotencyKey: 'job-key-1',
  });
  assert.equal(created.job.id, 'job-1');
  assert.equal(created.replayed, false);
  assert.equal(created.credit?.remaining, 0);

  const reviewed = await reviewDraft('job-1', 'draft-1', 'approved');
  assert.equal(reviewed.state, 'approved');

  const exported = await exportJob('job-1', ['draft-1']);
  assert.equal(exported.id, 'export-1');

  const file = await downloadJobExport('job-1', 'export-1');
  assert.equal(file.content, 'Approved export text');
  assert.equal(file.filename, 'follow-up-export-1.txt');

  const createRequest = requests.find(request => request.path === '/api/commerce/jobs' && request.method === 'POST');
  assert.equal(createRequest.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.equal(createRequest.headers.Authorization, `Bearer ${'s'.repeat(64)}`);
  assert.deepEqual(JSON.parse(createRequest.body), {
    agent: 'follow-up-desk', name: 'invoices.csv',
    content: 'invoice_id,customer,amount_pi,due_date,status', idempotencyKey: 'job-key-1',
  });

  const reviewRequest = requests.find(request => request.method === 'PATCH');
  assert.equal(reviewRequest?.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.deepEqual(JSON.parse(reviewRequest?.body), { state: 'approved' });

  const exportRequest = requests.find(request => request.path === '/api/commerce/jobs/job-1/export');
  assert.equal(exportRequest?.headers['X-Handoff-CSRF'], 'csrf-1');
  assert.deepEqual(JSON.parse(exportRequest?.body), { draftIds: ['draft-1'] });

  const downloadRequest = requests.find(request => request.path.endsWith('/exports/export-1'));
  assert.equal(downloadRequest?.headers.Authorization, `Bearer ${'s'.repeat(64)}`);
  assert.equal('X-Handoff-CSRF' in downloadRequest.headers, false);
});

test('hosted job writes and payment recovery refuse to send without a stored CSRF token', async t => {
  const previousFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('should not request'); };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  await assert.rejects(
    createJob({ agent: 'follow-up-desk', name: 'invoices.csv', content: 'x' }),
    /Reload and sign in again/,
  );
  await assert.rejects(reviewDraft('job-1', 'draft-1', 'approved'), /Reload and sign in again/);
  await assert.rejects(exportJob('job-1', ['draft-1']), /Reload and sign in again/);
  await assert.rejects(recoverPayment('pay-1'), /Reload and sign in again/);
  assert.equal(called, false);
});

test('job error copy maps hosted workflow and provider error codes', () => {
  assert.match(jobErrorCopy({ code: 'NO_JOB_CREDIT' }), /Buy another job/);
  assert.match(jobErrorCopy({ code: 'MODEL_UNAVAILABLE' }), /refunded/);
  assert.match(jobErrorCopy({ code: 'DUPLICATE_INVOICE' }), /duplicate row/);
  assert.match(jobErrorCopy({ code: 'BAD_NOTES' }), /notes/);
  assert.equal(jobErrorCopy({ message: 'Custom message' }), 'Custom message');
});

test('purchases parsing reads credits and pending checkouts', async t => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    assert.equal(String(url), '/api/commerce/purchases');
    return json(200, {
      credits: [credit],
      pending: [{
        id: 'intent-1', payment_id: null, state: 'open', agent: 'prospect-brief-desk',
        network: 'Pi Network', amount_stroops: '15000000',
        memo: 'Handoff Prospect Brief Desk / 1 job', created_at: now, expires_at: now + 86_400_000,
      }],
    });
  };
  t.after(() => { globalThis.fetch = previousFetch; });
  mockStorage(t);
  const purchases = await fetchPurchases();
  assert.equal(purchases?.credits.length, 1);
  assert.equal(purchases?.credits[0].remaining, 1);
  assert.equal(purchases?.pending.length, 1);
  assert.equal(purchases?.pending[0].agent, 'prospect-brief-desk');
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
