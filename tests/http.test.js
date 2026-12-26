import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { verifyDesktopWorkspace } from '../scripts/probe-desktop.mjs';
import { createApp } from '../server/app.js';
import { openStore } from '../server/store.js';
import { sampleCsv } from '../shared/invoices.js';
import { recapExample } from '../shared/recap.js';

async function fixture(t) {
  const store = openStore();
  const frontendDir = fileURLToPath(new URL('./fixtures/frontend/', import.meta.url));
  const { app, service } = createApp({store, frontendDir});
  const server = await new Promise(resolve => { const server = app.listen(0,'127.0.0.1', () => resolve(server)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { service.stop(); await new Promise(resolve => server.close(resolve)); store.close(); });
  const initial = await fetch(`${base}/api/bootstrap`);
  const cookie = initial.headers.get('set-cookie').split(';')[0];
  const { csrf } = await initial.json();
  async function request(path, {method = 'GET', body, headers = {}, csrfHeader = 'X-Handoff-CSRF'} = {}) {
    const response = await fetch(base + path, {method, headers:{ Cookie:cookie,
      ...(body !== undefined ? {'Content-Type':'application/json', Origin:base, [csrfHeader]:csrf} : {}),
      ...headers }, body:body === undefined ? undefined : JSON.stringify(body)});
    return { status:response.status, headers:response.headers,
      body:response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text() };
  }
  return { base, request, store, service, cookie, csrf };
}

test('local page and bootstrap have security headers and a private session', async t => {
  const { request, cookie } = await fixture(t);
  const page = await request('/');
  assert.equal(page.status,200);
  assert.match(page.body, /Handoff test frontend/);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.doesNotMatch(page.headers.get('content-security-policy'), /unsafe-inline|unsafe-eval/);
  assert.match(cookie,/handoff_local=/);
  const bootstrap = await request('/api/bootstrap');
  assert.equal(bootstrap.body.mode,'local');
  assert.equal(bootstrap.body.runs.length,0);
});
test('anonymous workspace reads are refused', async t => {
  const { base } = await fixture(t);
  const response = await fetch(base + '/api/workspace');
  assert.equal(response.status,401);
});
test('local commerce sample comparison is public, deterministic, and separate from workspace data', async t => {
  const { base, service } = await fixture(t);
  const first = await fetch(base + '/api/commerce/sample');
  assert.equal(first.status,200);
  const body = await first.json();
  assert.equal(body.id,'shared-studio-sample-v1');
  assert.equal(body.comparisons.length,4);
  assert.ok(body.comparisons.every(item => item.quality.passed === 3 &&
    item.quality.total === 3 && Array.isArray(item.quality.checks) &&
    item.content.length > 0 && Number.isInteger(item.delivery_ms) && item.delivery_ms >= 0));
  const second = await (await fetch(base + '/api/commerce/sample')).json();
  assert.deepEqual(second.comparisons.map(item => item.content),body.comparisons.map(item => item.content));
  assert.equal(service.snapshot().imports.length,0);
  assert.equal(service.snapshot().runs.length,0);
  assert.equal(service.snapshot().drafts.length,0);
});
test('workspace activation routes require a local session and expose no device credentials', async t => {
  const { base, request } = await fixture(t);
  assert.equal((await fetch(base + '/api/activation')).status,401);
  assert.deepEqual((await request('/api/bootstrap')).body.activation,{configured:false,active:false});
  assert.deepEqual((await request('/api/activation')).body,{configured:false,active:false});
  const claim={method:'POST',body:{code:'ABCD-EFGH-JKLM-NPQR',name:'Workspace test'}};
  assert.equal((await request('/api/activation/claim',{...claim,headers:{'X-Handoff-CSRF':'wrong'}})).status,403);
  assert.equal((await request('/api/activation/claim',claim)).body.code,'ACTIVATION_DISABLED');
  assert.equal((await request('/api/commerce/config')).status,404);
});
test('mutations require origin, CSRF, and JSON', async t => {
  const { request } = await fixture(t);
  const body = {name:'Invoice.csv',content:sampleCsv()};
  assert.equal((await request('/api/imports',{method:'POST',body,headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await request('/api/imports',{method:'POST',body,headers:{'X-Handoff-CSRF':'wrong'}})).status,403);
  assert.equal((await request('/api/imports',{method:'POST',body,headers:{'Content-Type':'text/plain'}})).status,415);
});
test('workspace clients can use the legacy CSRF header with a current session',async t=>{
  const {request}=await fixture(t);
  const mutation={method:'POST',body:{name:'Invoices.csv',content:sampleCsv()},csrfHeader:'X-Relay-CSRF'};
  const denied=await request('/api/imports',{...mutation,headers:{'X-Handoff-CSRF':'wrong'}});
  assert.equal(denied.body.code,'CSRF_DENIED');
  assert.equal((await request('/api/imports',mutation)).status,201);
});
test('DNS rebinding hostnames are refused', async t => {
  const { base } = await fixture(t);
  // Node fetch rewrites Host from the URL. Send the actual hostile header on the wire.
  const status = await new Promise((resolve, reject) => {
    const request = httpRequest(base + '/api/bootstrap', {headers:{Host:'attacker.example'}}, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error',reject);
    request.end();
  });
  assert.equal(status,403);
});
test('cross-site fetch metadata blocks workspace reads', async t => {
  const { request } = await fixture(t);
  assert.equal((await request('/api/workspace',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
});
test('invalid arrays, registers, and absent routes return useful errors', async t => {
  const { request } = await fixture(t);
  assert.equal((await request('/api/imports',{method:'POST',body:[]})).status,400);
  assert.equal((await request('/api/imports',{method:'POST',body:{name:'x',content:'invalid'}})).body.code,'BAD_CSV');
  assert.equal((await request('/api/does-not-exist')).status,404);
});
test('real HTTP import, grant, run, approval, export, and revocation loop', async t => {
  const { request } = await fixture(t);
  const input = await request('/api/imports',{method:'POST',body:{name:'Invoices.csv',content:sampleCsv()}});
  assert.equal(input.status,201);
  const grant = await request('/api/grants',{method:'POST',body:{inputIds:[input.body.id],tools:['read_invoices','draft_reminders','export_drafts']}});
  assert.equal(grant.status,201);
  assert.equal((await request('/api/runs',{method:'POST',body:{grantId:grant.body.id}})).status,201);
  const workspace = await request('/api/workspace');
  const draft = workspace.body.drafts[0];
  const selection = {grantId:grant.body.id,draftIds:[draft.id]};
  assert.equal((await request('/api/exports',{method:'POST',body:selection})).status,403);
  assert.equal((await request(`/api/drafts/${draft.id}`,{method:'PATCH',body:{state:'approved'}})).status,200);
  const exported = await request('/api/exports',{method:'POST',body:selection});
  assert.equal(exported.status,201);
  const download = await request(exported.body.url);
  assert.match(download.body,/Invoice INV-101/);
  assert.equal(download.headers.get('content-disposition'),
    `attachment; filename="handoff-follow-ups-${exported.body.id}.txt"`);
  await request(`/api/grants/${grant.body.id}/revoke`,{method:'POST',body:{}});
  assert.equal((await request(exported.body.url)).status,403);
});
test('recap desk runs through the local HTTP workspace with its own tools and export name', async t => {
  const { request } = await fixture(t);
  const input = await request('/api/imports',{method:'POST',body:{name:'Meeting notes.md',content:recapExample,agent:'recap-desk'}});
  assert.equal(input.status,201);
  assert.equal(input.body.agent,'recap-desk');
  assert.equal(input.body.count,3);
  const refused = await request('/api/grants',{method:'POST',body:{inputIds:[input.body.id],tools:['read_invoices','draft_reminders','export_drafts']}});
  assert.equal(refused.status,400);
  assert.equal(refused.body.code,'BAD_TOOLS');
  const grant = await request('/api/grants',{method:'POST',body:{inputIds:[input.body.id],tools:['read_notes','draft_recap','export_recap']}});
  assert.equal(grant.status,201);
  assert.equal(grant.body.agent,'recap-desk');
  const run = await request('/api/runs',{method:'POST',body:{grantId:grant.body.id,mode:'template'}});
  assert.equal(run.status,201);
  assert.equal(run.body.report.decisions,1);
  const { drafts } = (await request('/api/workspace')).body;
  const selection = {grantId:grant.body.id,draftIds:[drafts[0].id]};
  assert.equal((await request('/api/exports',{method:'POST',body:selection})).status,403);
  assert.equal((await request(`/api/drafts/${drafts[0].id}`,{method:'PATCH',body:{state:'approved'}})).status,200);
  const exported = await request('/api/exports',{method:'POST',body:selection});
  assert.equal(exported.status,201);
  const download = await request(exported.body.url);
  assert.match(download.body,/Decision: Launch the new pricing page next Thursday/);
  assert.match(download.body,/Source: Meeting notes\.md line 5/);
  assert.equal(download.headers.get('content-disposition'),
    `attachment; filename="handoff-recap-${exported.body.id}.txt"`);
});
test('database content cannot be fetched as a public file', async t => {
  const { request } = await fixture(t);
  assert.equal((await request('/data/handoff.db')).status,404);
  assert.equal((await request('/data/relay.db')).status,404);
  assert.equal((await request('/server/store.js')).status,404);
  assert.equal((await request('/frontend/app/page.tsx')).status,404);
});

test('the desktop workflow probe runs against a real workspace across a database reopen', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'handoff-desktop-test-'));
  const frontendDir = fileURLToPath(new URL('./fixtures/frontend/', import.meta.url));
  let close;
  t.after(async () => {
    await close?.();
    await rm(directory, { recursive: true, force: true });
  });
  await verifyDesktopWorkspace(async recreate => {
    assert.equal(recreate, Boolean(close));
    await close?.();
    close = undefined;
    const store = openStore(join(directory, 'handoff.db'));
    const { app, service } = createApp({ store, frontendDir });
    const server = await new Promise(resolve => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    close = async () => {
      service.stop();
      await new Promise(resolve => server.close(resolve));
      store.close();
    };
    return `http://127.0.0.1:${server.address().port}`;
  });
});
