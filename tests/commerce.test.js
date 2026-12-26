import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import { openEmbeddedCommerceDatabase } from '../server/commerce/embedded.js';
import { commerceConfig } from '../server/commerce/config.js';
import { createCommerceApp } from '../server/commerce/app.js';
import { createPiClient } from '../server/commerce/pi.js';
import { sampleCsv } from '../shared/invoices.js';
import { recapExample } from '../shared/recap.js';
import { supportExample } from '../shared/tickets.js';
import { prospectExample } from '../shared/prospects.js';

// Real Postgres + HTTP integration. The Pi and AI servers below are protocol fixtures,
// not evidence of real Pi sign-in, blockchain payment, or provider inference.
const MERCHANT = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const TOKEN_A = 'fixture-token-user-a-123456';
const TOKEN_B = 'fixture-token-user-b-123456';
const AI_KEY = 'fixture-ai-key';
const AI_MODEL = 'fixture-ai-model';
let db, piServer, aiServer, server, base, config;
let payments = new Map();
let calls = { approve: 0, complete: 0 };
let failure = null;
let scopes = ['username', 'payments'];
let aiRequests = [];
let aiFailure = null;
let seq = 0;

const listen = app => new Promise(resolve => {
  const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
});
const nextTx = () => (seq + 1).toString(16).padStart(64, '0');

before(async () => {
  db = await openEmbeddedCommerceDatabase(':memory:');
  piServer = await listen(createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/v2/me') {
      const token = req.headers.authorization?.slice(7);
      if (![TOKEN_A, TOKEN_B].includes(token)) { res.statusCode = 401; return res.end('{}'); }
      return res.end(JSON.stringify({
        uid: token === TOKEN_A ? 'uid-a' : 'uid-b', username: 'same-display-name',
        credentials: { scopes, valid_until: { iso8601: new Date(Date.now() + 3_600_000).toISOString() } },
      }));
    }
    if (req.headers.authorization !== 'Key fixture-server-key') { res.statusCode = 401; return res.end('{}'); }
    const match = req.url.match(/^\/v2\/payments\/([^/]+)(?:\/(approve|complete))?$/);
    const payment = match && payments.get(match[1]);
    if (!payment) { res.statusCode = 404; return res.end('{}'); }
    if (match[2] === 'approve') {
      calls.approve++;
      if (failure === 'approve') { res.statusCode = 503; return res.end('{}'); }
      payment.status.developer_approved = true;
    }
    if (match[2] === 'complete') {
      calls.complete++;
      let body = '';
      for await (const chunk of req) body += chunk;
      const txid = JSON.parse(body).txid;
      payment.transaction = { txid, verified: failure !== 'unverified' };
      payment.status.transaction_verified = failure !== 'unverified';
      payment.status.developer_completed = failure !== 'unverified';
      if (failure === 'lost-completion') { res.statusCode = 503; return res.end('{}'); }
    }
    res.end(JSON.stringify(payment));
  }));
  aiServer = await listen(createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== `Bearer ${AI_KEY}`) { res.statusCode = 401; return res.end('{}'); }
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: AI_MODEL }] }));
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw);
    aiRequests.push(payload);
    if (aiFailure === 'error') { res.statusCode = 503; return res.end('{}'); }
    if (aiFailure === 'invalid') {
      return res.end(JSON.stringify({ choices: [{ message: { content: '{}' } }] }));
    }
    const format = payload.response_format.json_schema;
    if (format.name === 'follow_up_drafts') {
      const count = format.schema.properties.drafts.minItems;
      const drafts = Array.from({ length: count }, (_, index) => ({
        row: index + 1, text: 'Would you mind sharing an update?',
      }));
      return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ drafts }) } }] }));
    }
    const key = Object.keys(format.schema.properties)[0];
    const count = format.schema.properties[key].minItems;
    const text = format.name === 'recap_items'
      ? row => `Neutral recap line ${row}.`
      : format.name === 'support_replies'
        ? () => 'We are checking your message and will share the next step.'
        : () => 'Reference the noted priorities and ask about the next decision.';
    const body = JSON.stringify({ [key]: Array.from({ length: count }, (_, index) => ({
      row: index + 1, text: text(index + 1),
    })) });
    res.end(JSON.stringify({ choices: [{ message: { content: body } }] }));
  }));
  config = commerceConfig({
    HANDOFF_PI_AUTH_ENABLED: '1', HANDOFF_PI_CHECKOUT_ENABLED: '1',
    HANDOFF_HOSTED_AGENTS: JSON.stringify([{
      id: 'prospect-brief-desk', title: 'Prospect Brief Desk',
      description: 'Turns prospect notes into a concise brief with open questions and an outreach angle.',
      category: 'Sales', author: 'Handoff', price: '1.6',
    }]),
    HANDOFF_SESSION_SECRET: 'test-secret-'.repeat(4),
    HANDOFF_PI_API_KEY: 'fixture-server-key', HANDOFF_PI_MERCHANT_ADDRESS: MERCHANT,
    HANDOFF_PI_PRICE: '1.25',
    HANDOFF_AI_BASE_URL: `http://127.0.0.1:${aiServer.address().port}/v1`,
    HANDOFF_AI_API_KEY: AI_KEY, HANDOFF_AI_MODEL: AI_MODEL,
  });
  const pi = createPiClient({ apiKey: config.apiKey, base: `http://127.0.0.1:${piServer.address().port}/v2` });
  const app = express();
  server = await listen(app);
  base = `http://127.0.0.1:${server.address().port}`;
  config.origin = base;
  config.origins = new Set([base]);
  app.use('/api/commerce', createCommerceApp({ config, database: db, pi }));
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (piServer) await new Promise(resolve => piServer.close(resolve));
  if (aiServer) await new Promise(resolve => aiServer.close(resolve));
  await db?.close();
});

beforeEach(async () => {
  await db.query(`TRUNCATE relay_job_exports,relay_job_drafts,relay_jobs,relay_job_credits,
    relay_desktop_logins,relay_payments,relay_intents,relay_sessions,relay_accounts,relay_auth_limits CASCADE`);
  payments = new Map();
  calls = { approve: 0, complete: 0 };
  failure = null;
  scopes = ['username', 'payments'];
  aiRequests = [];
  aiFailure = null;
  seq = 0;
  config.price = '12500000';
  config.merchant = MERCHANT;
  config.network = 'Pi Testnet';
  config.sandbox = true;
  config.checkoutEnabled = true;
  config.aiEnabled = true;
});

async function request(path, { session, body, method = body ? 'POST' : 'GET', headers = {}, csrfHeader = 'X-Handoff-CSRF' } = {}) {
  const response = await fetch(base + '/api/commerce' + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json', Origin: base } : {}),
      ...(session ? { Authorization: `Bearer ${session.token}`, [csrfHeader]: session.csrf } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}
async function download(path, session) {
  const response = await fetch(base + (path.startsWith('/api/commerce') ? path : '/api/commerce' + path), {
    headers: session ? { Authorization: `Bearer ${session.token}` } : {},
  });
  return { status: response.status, text: await response.text(), headers: response.headers };
}
async function login(token = TOKEN_A) {
  const response = await request('/auth/pi', { body: { accessToken: token, uid: 'forged-victim' } });
  assert.equal(response.status, 200);
  return { ...response.body, uid: token === TOKEN_A ? 'uid-a' : 'uid-b' };
}
async function createIntent(session, { agent = 'follow-up-desk', paymentId, txid } = {}) {
  const response = await request('/intents', { session, body: { agent, amount: 0.0000001 } });
  assert.equal(response.status, 201);
  const intent = response.body;
  const id = paymentId ?? `pay-${++seq}`;
  const transaction = txid ?? seq.toString(16).padStart(64, '0');
  payments.set(id, {
    identifier: id, user_uid: session.uid, amount: intent.amount, memo: intent.memo,
    metadata: intent.metadata, to_address: MERCHANT, from_address: MERCHANT,
    direction: 'user_to_app', network: config.network,
    status: { developer_approved: false, transaction_verified: false, developer_completed: false, cancelled: false, user_cancelled: false },
    transaction: null,
  });
  return { id, intent, txid: transaction };
}
async function buyJob(session, options = {}) {
  const created = await createIntent(session, options);
  const approved = await request(`/payments/${created.id}/approve`, { session, body: {} });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const complete = await request(`/payments/${created.id}/complete`, { session, body: { txid: created.txid } });
  assert.equal(complete.status, 200);
  return { ...created, credit: complete.body.credit };
}
const creditCount = async () => Number((await db.query('SELECT count(*) AS count FROM relay_job_credits')).rows[0].count);

test('commerce schema records all migrations and enables row level security', async () => {
  assert.deepEqual((await db.query('SELECT version FROM relay_schema_migrations ORDER BY version')).rows,
    Array.from({ length: 7 }, (_, index) => ({ version: index + 1 })));
  const rows = (await db.query(`SELECT c.relname AS name, c.relrowsecurity AS enabled
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname`)).rows;
  assert.deepEqual(rows.map(row => row.name), [
    'relay_accounts', 'relay_agents', 'relay_auth_limits', 'relay_deliverables',
    'relay_desktop_logins', 'relay_devices', 'relay_entitlements', 'relay_intents',
    'relay_job_credits', 'relay_job_drafts', 'relay_job_exports', 'relay_jobs',
    'relay_pairings', 'relay_payments', 'relay_schema_migrations', 'relay_sessions',
  ]);
  assert.ok(rows.every(row => row.enabled), 'every public commerce table must enable RLS');
});

test('sign-in uses verified app UID, not payload UID or username', async () => {
  const a = await login(); const b = await login(TOKEN_B);
  assert.notEqual(a.account.id, b.account.id);
  const rows = (await db.query('SELECT pi_uid FROM relay_accounts ORDER BY pi_uid')).rows;
  assert.deepEqual(rows.map(row => row.pi_uid), ['uid-a', 'uid-b']);
  const hashes = (await db.query('SELECT token_hash FROM relay_sessions')).rows;
  assert.ok(hashes.every(row => row.token_hash !== a.token && row.token_hash !== b.token));
  assert.equal((await request('/auth/pi', { body: { accessToken: 'invalid-token-123456' } })).status, 401);
  assert.equal((await db.query('SELECT count(*) AS count FROM relay_accounts')).rows[0].count, 2);
});

test('origin, CSRF, session, and JSON protect account mutations', async () => {
  assert.equal((await request('/auth/pi', { body: { accessToken: TOKEN_A }, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await request('/auth/desktop/start', { body: {}, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await request('/auth/desktop/start', { body: {}, headers: { Origin: undefined } })).status, 403);
  const session = await login();
  assert.equal((await request('/intents', { session, body: {}, headers: { 'X-Handoff-CSRF': 'wrong' } })).status, 403);
  assert.equal((await request('/intents', { session, body: {}, csrfHeader: 'X-Relay-CSRF' })).status, 201);
  assert.equal((await request('/purchases')).status, 401);
  assert.equal((await request('/jobs')).status, 401);
  assert.equal((await request('/jobs', { session, body: {} })).status, 400);
  const session2 = await login(TOKEN_B);
  assert.equal((await request('/logout', { session: session2, body: {} })).status, 200);
  assert.equal((await request('/purchases', { session: session2 })).status, 401);
  const next = await login();
  await db.query('UPDATE relay_sessions SET expires_at=0');
  assert.equal((await request('/purchases', { session: next })).status, 401);
});

test('the catalogue and public sample brief come from the server', async () => {
  const response = await request('/agents');
  const expected = {
    'follow-up-desk': ['Follow-up Desk', 'Productivity', '1.25'],
    'recap-desk': ['Recap Desk', 'Writing & Content', '0.75'],
    'support-reply-desk': ['Support Reply Desk', 'Customer Service', '1'],
    'prospect-brief-desk': ['Prospect Brief Desk', 'Sales', '1.6'],
  };
  assert.equal(response.body.agents.length, 4);
  for (const [id, [title, category, price]] of Object.entries(expected)) {
    const agent = response.body.agents.find(item => item.id === id);
    assert.ok(agent, `missing hosted bot ${id}`);
    assert.equal(agent.title, title);
    assert.equal(agent.author, 'Handoff');
    assert.equal(agent.category, category);
    assert.equal(agent.price, price);
  }
  const sample = await request('/sample');
  assert.equal(sample.status, 200);
  assert.equal(sample.body.id, 'shared-studio-sample-v1');
  assert.equal(sample.body.comparisons.length, 4);
  assert.ok(sample.body.comparisons.every(item => item.quality.passed === 3 && item.quality.total === 3));
});

test('price is server-owned, repeated intent requests reuse one intent, and each payment buys one job credit', async () => {
  const session = await login();
  const { id, intent, txid } = await createIntent(session);
  assert.equal(intent.amount, 1.25);
  assert.equal(intent.memo, 'Handoff Follow-up Desk / 1 job');
  assert.equal((await request('/intents', { session, body: { amount: 999 } })).body.id, intent.id);
  assert.equal((await request('/payments/' + id + '/approve', { session, body: {} })).status, 200);
  const complete = await request(`/payments/${id}/complete`, { session, body: { txid } });
  assert.equal(complete.status, 200);
  assert.equal(complete.body.credit.agent, 'follow-up-desk');
  assert.equal(complete.body.credit.total, 1);
  assert.equal(complete.body.credit.used, 0);
  assert.equal(complete.body.credit.remaining, 1);
  assert.equal(complete.body.entitlement, undefined);
  assert.equal(await creditCount(), 1);
  const second = await buyJob(session);
  assert.equal(second.credit.remaining, 1);
  const purchases = await request('/purchases', { session });
  assert.equal(purchases.body.credits.length, 2);
  assert.ok(purchases.body.credits.every(credit => credit.remaining === 1));
  assert.equal(purchases.body.entitlements, undefined);
  assert.equal((await request('/intents', { session, body: { agent: 'missing-bot' } })).status, 404);
  assert.equal((await request('/intents', { session, body: { agent: 'Bad Agent' } })).status, 400);
});

test('wrong payments are refused and unverified completion grants no credit', async () => {
  const session = await login();
  const { id, txid } = await createIntent(session);
  const original = structuredClone(payments.get(id));
  for (const change of [{ amount: 0.1 }, { network: 'Pi Network' }, { to_address: 'another-wallet' },
    { direction: 'app_to_user' }, { user_uid: 'uid-b' }, { memo: 'wrong memo' }]) {
    payments.set(id, { ...structuredClone(original), ...change });
    assert.equal((await request(`/payments/${id}/approve`, { session, body: {} })).status, 409);
  }
  assert.equal(calls.approve, 0);
  assert.equal(await creditCount(), 0);
  payments.set(id, original);
  await request(`/payments/${id}/approve`, { session, body: {} });
  failure = 'unverified';
  assert.equal((await request(`/payments/${id}/complete`, { session, body: { txid } })).status, 503);
  assert.equal(await creditCount(), 0);
});

test('approval retries, completion retries, recovery, and concurrent completion grant one credit', async () => {
  const session = await login();
  const { id, txid } = await createIntent(session);
  failure = 'approve';
  assert.equal((await request(`/payments/${id}/approve`, { session, body: {} })).status, 503);
  failure = null;
  assert.equal((await request(`/payments/${id}/approve`, { session, body: {} })).status, 200);
  assert.equal((await request(`/payments/${id}/approve`, { session, body: {} })).status, 200);
  assert.equal(calls.approve, 2);
  assert.equal(await creditCount(), 0);
  const [first, second] = await Promise.all([
    request(`/payments/${id}/complete`, { session, body: { txid } }),
    request(`/payments/${id}/complete`, { session, body: { txid } }),
  ]);
  assert.ok(first.status === 200 && second.status === 200);
  assert.equal(first.body.credit.id, second.body.credit.id);
  assert.equal(await creditCount(), 1);
  const other = await login(TOKEN_B);
  assert.equal((await request(`/payments/${id}/complete`, { session: other, body: { txid } })).status, 404);

  const lost = await createIntent(session);
  await request(`/payments/${lost.id}/approve`, { session, body: {} });
  failure = 'lost-completion';
  assert.equal((await request(`/payments/${lost.id}/complete`, { session, body: { txid: lost.txid } })).status, 503);
  assert.equal(await creditCount(), 1);
  failure = null;
  assert.equal((await request(`/payments/${lost.id}/recover`, { session, body: {} })).status, 200);
  assert.equal(await creditCount(), 2);
});

test('mismatched transaction hashes and cancelled payments cannot create credits', async () => {
  const session = await login();
  const { id, txid } = await createIntent(session);
  await request(`/payments/${id}/approve`, { session, body: {} });
  payments.get(id).transaction = { txid, verified: true };
  assert.equal((await request(`/payments/${id}/complete`, { session, body: { txid: 'b'.repeat(64) } })).status, 409);
  assert.equal(await creditCount(), 0);

  const cancelled = await createIntent(session, { agent: 'recap-desk' });
  await request(`/payments/${cancelled.id}/approve`, { session, body: {} });
  payments.get(cancelled.id).status.user_cancelled = true;
  assert.equal((await request(`/payments/${cancelled.id}/recover`, { session, body: {} })).status, 409);
  const next = await request('/intents', { session, body: { agent: 'recap-desk' } });
  assert.equal(next.status, 201);
  assert.notEqual(next.body.id, cancelled.intent.id);
});

test('a transaction hash cannot fund a second job credit', async () => {
  const session = await login();
  const first = await buyJob(session);
  const secondIntent = await request('/intents', { session, body: {} });
  const secondId = `pay-${++seq}`;
  payments.set(secondId, {
    ...structuredClone(payments.get(first.id)), identifier: secondId,
    metadata: secondIntent.body.metadata, memo: secondIntent.body.memo, amount: secondIntent.body.amount,
    status: { developer_approved: false, transaction_verified: false, developer_completed: false, cancelled: false, user_cancelled: false },
    transaction: null,
  });
  await request(`/payments/${secondId}/approve`, { session, body: {} });
  assert.equal((await request(`/payments/${secondId}/complete`, { session, body: { txid: first.txid } })).status, 409);
  assert.equal(await creditCount(), 1);
});

test('a hosted job runs through the provider, consumes one credit, supports idempotency, review, and export', async () => {
  const session = await login();
  const bought = await buyJob(session);
  assert.equal(bought.credit.remaining, 1);
  const today = new Date().toISOString().slice(0, 10);
  const body = { agent: 'follow-up-desk', name: 'invoices.csv', content: sampleCsv(today), idempotencyKey: 'job-1' };
  const created = await request('/jobs', { session, body });
  assert.equal(created.status, 201);
  assert.equal(created.body.job.state, 'completed');
  assert.equal(created.body.job.agent, 'follow-up-desk');
  assert.equal(created.body.drafts.length, 2);
  assert.deepEqual(created.body.drafts.map(draft => draft.item_id), ['INV-101', 'INV-102']);
  assert.match(created.body.drafts[0].body, /invoice INV-101 for 12\.5 Pi/);
  assert.equal(created.body.credit.used, 1);
  assert.equal(created.body.credit.remaining, 0);
  assert.equal(aiRequests.length, 1);
  assert.equal(aiRequests[0].model, AI_MODEL);
  assert.doesNotMatch(JSON.stringify(aiRequests[0]), /INV-101|Studio North|12\.5/);
  assert.equal((await creditCount()), 1);
  assert.equal((await request('/purchases', { session })).body.credits[0].remaining, 0);

  const replay = await request('/jobs', { session, body });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.replayed, true);
  assert.equal(replay.body.job.id, created.body.job.id);
  assert.equal(replay.body.drafts.length, 2);
  assert.equal(aiRequests.length, 1);
  assert.equal((await request('/jobs', { session, body: { ...body, idempotencyKey: 'job-2' } })).status, 402);
  assert.equal(aiRequests.length, 1);

  const list = await request('/jobs', { session });
  assert.equal(list.body.jobs.length, 1);
  assert.equal(list.body.jobs[0].draft_count, 2);
  const detail = await request(`/jobs/${created.body.job.id}`, { session });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.drafts.length, 2);
  const other = await login(TOKEN_B);
  assert.equal((await request(`/jobs/${created.body.job.id}`, { session: other })).status, 404);
  assert.equal((await request('/jobs', { session: other })).body.jobs.length, 0);

  const [first, second] = created.body.drafts;
  assert.equal((await request(`/jobs/${created.body.job.id}/export`, {
    session, body: { draftIds: [first.id] },
  })).status, 403);
  const approved = await request(`/jobs/${created.body.job.id}/drafts/${first.id}`, {
    session, method: 'PATCH', body: { state: 'approved' },
  });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.draft.state, 'approved');
  assert.equal((await request(`/jobs/${created.body.job.id}/drafts/${first.id}`, {
    session, method: 'PATCH', body: { state: 'bad' },
  })).status, 400);
  assert.equal((await request(`/jobs/${created.body.job.id}/exports/bad`, { session })).status, 404);
  const exported = await request(`/jobs/${created.body.job.id}/export`, {
    session, body: { draftIds: [first.id] },
  });
  assert.equal(exported.status, 201);
  assert.match(exported.body.url, /^\/api\/commerce\/jobs\/.+\/exports\/.+$/);
  const file = await download(exported.body.url, session);
  assert.equal(file.status, 200);
  assert.match(file.text, /Invoice INV-101/);
  assert.match(file.text, /Studio North/);
  assert.doesNotMatch(file.text, /INV-102/);
  assert.equal((await download(exported.body.url, null)).status, 401);
  assert.equal((await request(`/jobs/${created.body.job.id}/export`, {
    session, body: { draftIds: [second.id] },
  })).status, 403);
  assert.equal((await request(`/jobs/${created.body.job.id}/export`, {
    session: other, body: { draftIds: [first.id] },
  })).status, 404);
});

test('invalid input and empty work do not consume a credit, and provider failures refund it', async () => {
  const session = await login();
  await buyJob(session, { agent: 'follow-up-desk' });
  assert.equal((await request('/jobs', {
    session, body: { agent: 'follow-up-desk', name: 'bad.csv', content: 'not,a,valid,register' },
  })).status, 400);
  assert.equal((await request('/jobs', {
    session, body: { agent: 'follow-up-desk', name: 'empty.csv',
      content: 'invoice_id,customer,amount_pi,due_date,status\nINV-9,Studio North,1,2099-01-01,unpaid\n' },
  })).status, 422);
  assert.equal(aiRequests.length, 0);
  assert.equal((await request('/purchases', { session })).body.credits[0].remaining, 1);

  aiFailure = 'error';
  const failed = await request('/jobs', {
    session, body: { agent: 'follow-up-desk', name: 'invoices.csv',
      content: sampleCsv(new Date().toISOString().slice(0, 10)) },
  });
  assert.equal(failed.status, 503);
  assert.equal(failed.body.code, 'MODEL_UNAVAILABLE');
  assert.equal((await request('/purchases', { session })).body.credits[0].remaining, 1);
  const failedJobs = await request('/jobs', { session });
  assert.equal(failedJobs.body.jobs.length, 1);
  assert.equal(failedJobs.body.jobs[0].state, 'failed');
  assert.equal(failedJobs.body.jobs[0].error_code, 'MODEL_UNAVAILABLE');

  aiFailure = 'invalid';
  const invalid = await request('/jobs', {
    session, body: { agent: 'follow-up-desk', name: 'invoices.csv',
      content: sampleCsv(new Date().toISOString().slice(0, 10)) },
  });
  assert.equal(invalid.status, 502);
  assert.equal(invalid.body.code, 'MODEL_OUTPUT_INVALID');
  assert.equal((await request('/purchases', { session })).body.credits[0].remaining, 1);

  aiFailure = null;
  const ok = await request('/jobs', {
    session, body: { agent: 'follow-up-desk', name: 'invoices.csv',
      content: sampleCsv(new Date().toISOString().slice(0, 10)) },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.credit.remaining, 0);
});

test('all four hosted workflows run through the provider and keep account boundaries', async () => {
  const session = await login();
  const today = new Date().toISOString().slice(0, 10);
  const cases = [
    ['follow-up-desk', 'invoices.csv', sampleCsv(today)],
    ['recap-desk', 'notes.md', recapExample],
    ['support-reply-desk', 'tickets.csv', supportExample],
    ['prospect-brief-desk', 'prospects.csv', prospectExample],
  ];
  for (const [agent, name, content] of cases) {
    await buyJob(session, { agent });
    const response = await request('/jobs', { session, body: { agent, name, content } });
    assert.equal(response.status, 201, agent);
    assert.equal(response.body.job.state, 'completed');
    assert.equal(response.body.drafts.length > 0, true);
    assert.ok(response.body.drafts.every(draft => draft.state === 'pending' && draft.body.length > 0));
    assert.equal(response.body.credit.remaining, 0);
  }
  assert.equal(aiRequests.length, 4);
});

test('config reports hosted jobs and AI availability', async () => {
  const response = await request('/config');
  assert.deepEqual(response.body, {
    authEnabled: true, databaseReady: true, checkoutEnabled: true,
    jobsEnabled: true, aiEnabled: true, network: 'Pi Testnet', sandbox: true, price: '12500000',
  });
  assert.equal('activationReady' in response.body, false);
});

test('desktop QR login pairs the phone Pi session with a single-use PC session', async () => {
  const started = await request('/auth/desktop/start', { body: {} });
  assert.equal(started.status, 201);
  assert.match(started.body.code, /^[a-f0-9]{36}$/);
  assert.match(started.body.pollToken, /^[a-f0-9]{64}$/);
  assert.equal(started.body.approvalUrl, `${base}/auth/desktop/?code=${started.body.code}`);
  assert.ok(started.body.expiresAt > Date.now());
  assert.deepEqual((await request('/auth/desktop/status', { body: { pollToken: started.body.pollToken } })).body, { state: 'pending' });
  assert.equal((await request('/auth/desktop/status', { body: { pollToken: 'bad' } })).status, 404);
  assert.equal((await request('/auth/desktop/status', { body: { pollToken: 'f'.repeat(64) } })).status, 404);

  const phone = await login(TOKEN_A);
  assert.equal((await request('/auth/desktop/approve', { session: phone, body: { code: '0'.repeat(36) } })).status, 404);
  const approved = await request('/auth/desktop/approve', { session: phone, body: { code: started.body.code } });
  assert.equal(approved.status, 200);
  assert.deepEqual(approved.body, { ok: true });
  assert.equal((await request('/auth/desktop/approve', { session: phone, body: { code: started.body.code } })).status, 404);

  const ready = await request('/auth/desktop/status', { body: { pollToken: started.body.pollToken } });
  assert.equal(ready.status, 200);
  assert.equal(ready.body.state, 'approved');
  assert.deepEqual(ready.body.account, phone.account);
  assert.match(ready.body.token, /^[a-f0-9]{64}$/);
  assert.match(ready.body.csrf, /^[a-f0-9]{48}$/);
  assert.match(ready.headers.get('set-cookie') ?? '', /^relay_commerce=[a-f0-9]{64};/);
  const pc = { token: ready.body.token, csrf: ready.body.csrf, uid: 'uid-a' };
  assert.equal((await request('/purchases', { session: pc })).status, 200);
  assert.equal((await request('/intents', { session: pc, body: { agent: 'recap-desk' } })).status, 201);
  assert.deepEqual((await request('/auth/desktop/status', { body: { pollToken: started.body.pollToken } })).body, { state: 'expired' });

  const expired = await request('/auth/desktop/start', { body: {} });
  await db.query('UPDATE relay_desktop_logins SET expires_at=0');
  assert.equal((await request('/auth/desktop/approve', { session: phone, body: { code: expired.body.code } })).status, 404);
  assert.deepEqual((await request('/auth/desktop/status', { body: { pollToken: expired.body.pollToken } })).body, { state: 'expired' });
});
