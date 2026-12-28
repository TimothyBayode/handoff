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
  assert.deepEqual({ hires: summary.hires, credits: summary.credits, pending: summary.pending }, {
    hires: 3, credits: 3, pending: 1,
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
  assert.equal(purchases.credits.length, 3);
  assert.ok(purchases.credits.every(credit => credit.remaining === 1 && credit.used === 0));
  assert.equal(purchases.pending.length, 1);
  assert.equal(purchases.pending[0].agent, 'prospect-brief-desk');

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
  assert.equal((await stalePurchases.json()).credits.length, 3);
});

test('dev preview resets dependent purchase rows on repeated prepare', async t => {
  const db = await openEmbeddedCommerceDatabase(':memory:');
  t.after(() => db.close());
  const config = commerceConfig({
    HANDOFF_PI_AUTH_ENABLED: '0',
    HANDOFF_PI_CHECKOUT_ENABLED: '0',
    HANDOFF_PI_NETWORK: 'Pi Testnet',
    HANDOFF_PI_SANDBOX: '1',
  });
  const preview = createDevPreview({ database: db, config });
  const first = await preview.prepare();
  const accountId = first.accountId;
  const now = Date.now();

  await db.query(`INSERT INTO relay_entitlements(id,account_id,payment_id,agent,network,starts_at,expires_at)
    VALUES('preview-entitlement',$1,'preview-payment-follow-up','follow-up-desk','Pi Testnet',$2,$3)`,
  [accountId, now, now + 86_400_000]);
  await db.query(`INSERT INTO relay_pairings(id,account_id,entitlement_id,code_hash,expires_at,used_at,created_at)
    VALUES('preview-pairing',$1,'preview-entitlement','hash', $2, NULL, $3)`, [accountId, now, now]);
  await db.query(`INSERT INTO relay_devices(id,account_id,entitlement_id,public_key,name,revoked_at,created_at,last_seen_at)
    VALUES('preview-device',$1,'preview-entitlement','public-key','Preview device',NULL,$2,$2)`, [accountId, now]);
  await db.query(`INSERT INTO relay_deliverables(id,account_id,entitlement_id,agent,source,version,request,content,quality,delivery_ms,created_at)
    VALUES('preview-deliverable',$1,'preview-entitlement','follow-up-desk','preview',1,'','content','good',10,$2)`, [accountId, now]);
  await db.query(`INSERT INTO relay_jobs(id,account_id,credit_id,agent,name,content,state,idempotency_key,report,error_code,created_at,started_at,finished_at,expires_at)
    VALUES('preview-job',$1,'preview-credit-follow-up','follow-up-desk','Preview job','content','completed','key','report',NULL,$2,$2,$2,$3)`,
  [accountId, now, now + 86_400_000]);
  await db.query(`INSERT INTO relay_job_drafts(id,job_id,account_id,input_name,item_id,item_label,source_row,body,meta,state,created_at)
    VALUES('preview-draft','preview-job',$1,'input.csv','item','Label',1,'body','{}','pending',$2)`, [accountId, now]);
  await db.query(`INSERT INTO relay_job_exports(id,job_id,account_id,content,created_at)
    VALUES('preview-export','preview-job',$1,'export',$2)`, [accountId, now]);

  const second = await preview.prepare();
  assert.deepEqual({ hires: second.hires, credits: second.credits, pending: second.pending }, {
    hires: 3, credits: 3, pending: 1,
  });
  for (const table of [
    'relay_jobs', 'relay_job_drafts', 'relay_job_exports', 'relay_payments',
    'relay_entitlements', 'relay_pairings', 'relay_devices', 'relay_deliverables',
  ]) {
    const expected = table === 'relay_payments' ? 3 : 0;
    const count = Number((await db.query(`SELECT count(*) AS count FROM ${table}`)).rows[0].count);
    assert.equal(count, expected, table);
  }
  assert.equal(Number((await db.query('SELECT count(*) AS count FROM relay_job_credits')).rows[0].count), 3);
  assert.equal(Number((await db.query('SELECT count(*) AS count FROM relay_intents')).rows[0].count), 4);
});
