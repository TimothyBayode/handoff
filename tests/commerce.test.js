import test, {before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {generateKeyPairSync} from 'node:crypto';
import express from 'express';
import {openEmbeddedCommerceDatabase} from '../server/commerce/embedded.js';
import {applyCommerceMigrations} from '../server/commerce/database.js';
import {commerceConfig} from '../server/commerce/config.js';
import {createCommerceApp} from '../server/commerce/app.js';
import {createPiClient} from '../server/commerce/pi.js';
import {createActivation} from '../server/activation.js';
import {createService} from '../server/service.js';
import {readEntitlementClaims} from '../server/entitlement-token.js';
import {openStore} from '../server/store.js';
import {sampleCsv} from '../shared/invoices.js';

// Real Postgres + HTTP integration. The Pi server below is a protocol fixture,
// not evidence of a real Pi sign-in or blockchain payment.
const MERCHANT='GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const TOKEN_A='fixture-token-user-a-123456';
const TOKEN_B='fixture-token-user-b-123456';
const TX='a'.repeat(64);
const LEGACY_MEMO='Relay Follow-up Desk / 30-day Testnet access';
let db,provider,server,base,config;
const entitlementKeys=generateKeyPairSync('ed25519');
const PRIVATE_KEY=entitlementKeys.privateKey.export({format:'der',type:'pkcs8'}).toString('base64');
const PUBLIC_KEY=entitlementKeys.publicKey.export({format:'der',type:'spki'}).toString('base64');
let payments=new Map(),calls={approve:0,complete:0},failure=null;
let scopes=['username','payments'];

const listen=app=>new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
before(async()=>{
  db=await openEmbeddedCommerceDatabase(':memory:');
  provider=await listen(createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json');
    if(req.url==='/v2/me') {
      const token=req.headers.authorization?.slice(7);
      if(![TOKEN_A,TOKEN_B].includes(token)) {res.statusCode=401;return res.end('{}');}
      return res.end(JSON.stringify({uid:token===TOKEN_A?'uid-a':'uid-b',username:'same-display-name',
        credentials:{scopes,valid_until:{iso8601:new Date(Date.now()+3_600_000).toISOString()}}}));
    }
    if(req.headers.authorization!=='Key fixture-server-key') {res.statusCode=401;return res.end('{}');}
    const match=req.url.match(/^\/v2\/payments\/([^/]+)(?:\/(approve|complete))?$/);
    const payment=match&&payments.get(match[1]);
    if(!payment) {res.statusCode=404;return res.end('{}');}
    if(match[2]==='approve') {
      calls.approve++;
      if(failure==='approve') {res.statusCode=503;return res.end('{}');}
      payment.status.developer_approved=true;
    }
    if(match[2]==='complete') {
      calls.complete++;
      let body='';for await(const chunk of req)body+=chunk;
      const txid=JSON.parse(body).txid;
      payment.transaction={txid,verified:failure!=='unverified'};
      payment.status.transaction_verified=failure!=='unverified';
      payment.status.developer_completed=failure!=='unverified';
      if(failure==='lost-completion') {res.statusCode=503;return res.end('{}');}
    }
    res.end(JSON.stringify(payment));
  }));
  config=commerceConfig({HANDOFF_PI_AUTH_ENABLED:'1',HANDOFF_PI_CHECKOUT_ENABLED:'1',
    HANDOFF_HOSTED_AGENTS:JSON.stringify([{id:'prospect-brief-desk',title:'Prospect Brief Desk',
      description:'Turns prospect notes into a concise brief with open questions and an outreach angle.',
      category:'Sales',author:'Handoff',price:'1.6'}]),
    HANDOFF_SESSION_SECRET:'test-secret-'.repeat(4),HANDOFF_PI_API_KEY:'fixture-server-key',
    HANDOFF_PI_MERCHANT_ADDRESS:MERCHANT,HANDOFF_PI_PRICE:'1.25',HANDOFF_DEVICE_ACTIVATION_ENABLED:'1',
    HANDOFF_ENTITLEMENT_PRIVATE_KEY:PRIVATE_KEY,HANDOFF_ENTITLEMENT_PUBLIC_KEY:PUBLIC_KEY,HANDOFF_ENTITLEMENT_KID:'test-key-1'});
  const pi=createPiClient({apiKey:config.apiKey,base:`http://127.0.0.1:${provider.address().port}/v2`});
  const app=express();
  server=await listen(app);
  base=`http://127.0.0.1:${server.address().port}`;
  config.origin=base;config.origins=new Set([base]);
  app.use('/api/commerce',createCommerceApp({config,database:db,pi}));
});
after(async()=>{
  if(server) await new Promise(resolve=>server.close(resolve));
  if(provider) await new Promise(resolve=>provider.close(resolve));
  await db?.close();
});
beforeEach(async()=>{
  await db.query('TRUNCATE relay_entitlements,relay_payments,relay_intents,relay_sessions,relay_accounts,relay_auth_limits CASCADE');
  payments=new Map();calls={approve:0,complete:0};failure=null;
  scopes=['username','payments'];config.price='12500000';config.merchant=MERCHANT;
});

async function request(path,{session,body,method=body?'POST':'GET',headers={},csrfHeader='X-Handoff-CSRF'}={}) {
  const response=await fetch(base+'/api/commerce'+path,{method,headers:{...(body?{'Content-Type':'application/json',Origin:base}:{}),
    ...(session?{Authorization:`Bearer ${session.token}`,[csrfHeader]:session.csrf}:{}),...headers},
    body:body?JSON.stringify(body):undefined});
  return {status:response.status,body:await response.json(),headers:response.headers};
}
async function login(token=TOKEN_A) {
  const response=await request('/auth/pi',{body:{accessToken:token,uid:'forged-victim'}});
  assert.equal(response.status,200);return response.body;
}
async function purchase(session,id='pay-a',agent='follow-up-desk') {
  const response=await request('/intents',{session,body:{agent,amount:0.0000001}});
  assert.equal(response.status,201);
  const intent=response.body;
  payments.set(id,{identifier:id,user_uid:session===null?'':'uid-a',amount:intent.amount,memo:intent.memo,
    metadata:intent.metadata,to_address:MERCHANT,from_address:MERCHANT,direction:'user_to_app',network:'Pi Testnet',
    status:{developer_approved:false,transaction_verified:false,developer_completed:false,cancelled:false,user_cancelled:false},transaction:null});
  return {id,intent};
}
const count=async()=>Number((await db.query('SELECT count(*) AS count FROM relay_entitlements')).rows[0].count);
async function machine(path,body) {
  const response=await fetch(base+'/api/commerce'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {status:response.status,body:await response.json()};
}

test('commerce schema records its applied migration',async()=>{
  assert.deepEqual((await db.query('SELECT version FROM relay_schema_migrations ORDER BY version')).rows,[{version:1},{version:2},{version:3},{version:4},{version:5},{version:6}]);
});
test('commerce tables enable row level security against public API access',async()=>{
  const rows=(await db.query(`SELECT c.relname AS name, c.relrowsecurity AS enabled
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname`)).rows;
  assert.deepEqual(rows.map(row=>row.name),[
    'relay_accounts','relay_agents','relay_auth_limits','relay_deliverables','relay_devices',
    'relay_entitlements','relay_intents','relay_pairings','relay_payments',
    'relay_schema_migrations','relay_sessions'
  ]);
  assert.ok(rows.every(row=>row.enabled),'every public commerce table must enable RLS');
});
test('sign-in uses verified app UID, not payload UID or username',async()=>{
  const a=await login();const b=await login(TOKEN_B);
  assert.notEqual(a.account.id,b.account.id);
  const rows=(await db.query('SELECT pi_uid FROM relay_accounts ORDER BY pi_uid')).rows;
  assert.deepEqual(rows.map(row=>row.pi_uid),['uid-a','uid-b']);
  const hashes=(await db.query('SELECT token_hash FROM relay_sessions')).rows;
  assert.ok(hashes.every(row=>row.token_hash!==a.token&&row.token_hash!==b.token));
});
test('invalid Pi tokens cannot create an account',async()=>{
  assert.equal((await request('/auth/pi',{body:{accessToken:'invalid-token-123456'}})).status,401);
  assert.equal((await db.query('SELECT * FROM relay_accounts')).rows.length,0);
});
test('origin and CSRF protect account and checkout mutations',async()=>{
  assert.equal((await request('/auth/pi',{body:{accessToken:TOKEN_A},headers:{Origin:'https://evil.example'}})).status,403);
  const session=await login();
  assert.equal((await request('/intents',{session,body:{},headers:{'X-Handoff-CSRF':'wrong'}})).status,403);
  assert.equal((await request('/purchases')).status,401);
});
test('older clients can use the legacy CSRF header but it does not override the current header',async()=>{
  const session=await login();
  const checkout={session,body:{},csrfHeader:'X-Relay-CSRF'};
  assert.equal((await request('/intents',{...checkout,headers:{'X-Handoff-CSRF':'wrong'}})).body.code,'CSRF_DENIED');
  assert.equal((await request('/intents',checkout)).status,201);
});
test('price is server-owned and repeated intent requests reuse one intent',async()=>{
  const session=await login();const {intent}=await purchase(session);
  assert.equal(intent.amount,1.25);
  assert.equal(intent.memo,'Handoff Follow-up Desk / 30-day access');
  const again=await request('/intents',{session,body:{amount:999}});
  assert.deepEqual(again.body,intent);
});
test('the hosted bot catalogue comes from the server',async()=>{
  const response=await request('/agents');
  assert.equal(response.status,200);
  const expected={
    'follow-up-desk':['Follow-up Desk','Productivity','1.25'],
    'recap-desk':['Recap Desk','Writing & Content','0.75'],
    'support-reply-desk':['Support Reply Desk','Customer Service','1'],
    'prospect-brief-desk':['Prospect Brief Desk','Sales','1.6']
  };
  assert.equal(response.body.agents.length,4);
  for(const [id,[title,category,price]] of Object.entries(expected)) {
    const agent=response.body.agents.find(item=>item.id===id);
    assert.ok(agent,`missing hosted bot ${id}`);
    assert.equal(agent.title,title);
    assert.equal(agent.author,'Handoff');
    assert.equal(agent.category,category);
    assert.equal(agent.price,price);
  }
});
test('a bot is hired at its own price and records its own access',async()=>{
  const session=await login();
  const {id,intent}=await purchase(session,'pay-prospect','prospect-brief-desk');
  assert.equal(intent.amount,1.6);
  assert.equal(intent.memo,'Handoff Prospect Brief Desk / 30-day access');
  assert.equal(intent.metadata.agent,'prospect-brief-desk');
  assert.equal((await request(`/payments/${id}/approve`,{session,body:{}})).status,200);
  const completed=await request(`/payments/${id}/complete`,{session,body:{txid:TX}});
  assert.equal(completed.status,200);
  assert.equal(completed.body.entitlement.agent,'prospect-brief-desk');
});
test('an unknown bot cannot be hired',async()=>{
  const session=await login();
  assert.equal((await request('/intents',{session,body:{agent:'missing-bot'}})).status,404);
});
test('another hosted bot purchase cannot unlock Follow-up Desk activation',async()=>{
  const session=await login();
  const recap=await purchase(session,'pay-recap','recap-desk');
  assert.equal(recap.intent.amount,0.75);
  assert.equal(recap.intent.memo,'Handoff Recap Desk / 30-day access');
  assert.equal((await request(`/payments/${recap.id}/approve`,{session,body:{}})).status,200);
  assert.equal((await request(`/payments/${recap.id}/complete`,{session,body:{txid:TX}})).status,200);
  const blocked=await request('/devices/pairing',{session,body:{}});
  assert.equal(blocked.status,403);
  assert.equal(blocked.body.code,'ENTITLEMENT_REQUIRED');
  const follow=await purchase(session,'pay-follow','follow-up-desk');
  assert.equal((await request(`/payments/${follow.id}/approve`,{session,body:{}})).status,200);
  assert.equal((await request(`/payments/${follow.id}/complete`,{session,body:{txid:'b'.repeat(64)}})).status,200);
  assert.equal((await request('/devices/pairing',{session,body:{}})).status,201);
});
test('a recap desk purchase activates only a recap device',async()=>{
  const session=await login();
  const recap=await purchase(session,'pay-recap-agent','recap-desk');
  assert.equal(recap.intent.amount,0.75);
  assert.equal((await request(`/payments/${recap.id}/approve`,{session,body:{}})).status,200);
  assert.equal((await request(`/payments/${recap.id}/complete`,{session,body:{txid:'c'.repeat(64)}})).status,200);
  assert.equal((await request('/devices/pairing',{session,body:{agent:'Bad Agent'}})).status,400);
  const blocked=await request('/devices/pairing',{session,body:{}});
  assert.equal(blocked.status,403);
  assert.equal(blocked.body.code,'ENTITLEMENT_REQUIRED');
  const pairing=await request('/devices/pairing',{session,body:{agent:'recap-desk'}});
  assert.equal(pairing.status,201);
  const keys=generateKeyPairSync('ed25519');
  const publicKey=keys.publicKey.export({format:'der',type:'spki'}).toString('base64');
  const claim=await machine('/devices/claim',{code:pairing.body.code,publicKey,name:'Recap PC'});
  assert.equal(claim.status,201);
  assert.equal(readEntitlementClaims(claim.body.token).agent,'recap-desk');
  const status=await machine('/devices/status',{token:claim.body.token});
  assert.equal(status.status,200);
  assert.equal(status.body.active,true);
});
test('checkout can run on Pi Network in live mode',()=>{
  const settings={HANDOFF_PI_AUTH_ENABLED:'1',HANDOFF_PI_CHECKOUT_ENABLED:'1',HANDOFF_PI_NETWORK:'Pi Network',
    HANDOFF_PI_SANDBOX:'0',HANDOFF_SESSION_SECRET:'test-secret-'.repeat(4),HANDOFF_PI_API_KEY:'fixture-server-key',
    HANDOFF_PI_MERCHANT_ADDRESS:MERCHANT,HANDOFF_PI_PRICE:'1.25'};
  const mainnet=commerceConfig(settings);
  assert.equal(mainnet.checkoutEnabled,true);
  assert.equal(mainnet.network,'Pi Network');
  assert.equal(mainnet.sandbox,false);
  assert.equal(commerceConfig({...settings,HANDOFF_PI_PRICE:''}).checkoutEnabled,true);
  assert.throws(()=>commerceConfig({...settings,HANDOFF_PI_SANDBOX:'1'}),/sandbox mode/);
});
test('a version 2 purchase keeps its original memo through migration and recovery',async()=>{
  const session=await login();
  const now=Date.now();
  await db.transaction(async tx=>{
    // Re-create version 2 in the in-memory test database, then apply the real migration.
    await tx.query('ALTER TABLE relay_intents DROP COLUMN memo');
    await tx.query('DELETE FROM relay_schema_migrations WHERE version=3');
    await tx.query(`INSERT INTO relay_intents(id,account_id,agent,network,merchant,amount_stroops,state,created_at,expires_at)
      VALUES('older-intent',$1,'follow-up-desk','Pi Testnet',$2,12500000,'open',$3,$4)`,[session.account.id,MERCHANT,now,now+60_000]);
    await applyCommerceMigrations(tx);
  });
  const {id,intent}=await purchase(session);
  assert.equal(intent.id,'older-intent');
  assert.equal(intent.memo,LEGACY_MEMO);
  assert.equal((await request(`/payments/${id}/approve`,{session,body:{}})).status,200);
  payments.get(id).transaction={txid:TX,verified:true};
  assert.equal((await request(`/payments/${id}/recover`,{session,body:{}})).status,200);
  assert.equal(await count(),1);
});
test('another account cannot approve or recover your payment',async()=>{
  const a=await login();const b=await login(TOKEN_B);await purchase(a);
  assert.equal((await request('/payments/pay-a/approve',{session:b,body:{}})).status,404);
  assert.equal(calls.approve,0);assert.equal(await count(),0);
});
test('wrong amounts, networks, recipients, directions, and memos are refused before approval',async()=>{
  const session=await login();await purchase(session);
  const original=structuredClone(payments.get('pay-a'));
  for(const change of [{amount:0.1},{network:'Pi Network'},{to_address:'another-wallet'},{direction:'app_to_user'},{user_uid:'uid-b'},{memo:LEGACY_MEMO}]) {
    payments.set('pay-a',{...structuredClone(original),...change});
    assert.equal((await request('/payments/pay-a/approve',{session,body:{}})).status,409);
  }
  assert.equal(calls.approve,0);assert.equal(await count(),0);
});
test('approval can retry, grants nothing, and cannot bind a second payment',async()=>{
  const session=await login();await purchase(session);
  failure='approve';
  assert.equal((await request('/payments/pay-a/approve',{session,body:{}})).status,503);
  failure=null;
  assert.equal((await request('/payments/pay-a/approve',{session,body:{}})).status,200);
  assert.equal((await request('/payments/pay-a/approve',{session,body:{}})).status,200);
  assert.equal(calls.approve,2);assert.equal(await count(),0);
  payments.set('pay-b',{...structuredClone(payments.get('pay-a')),identifier:'pay-b'});
  assert.equal((await request('/payments/pay-b/approve',{session,body:{}})).status,409);
});
test('unverified completion cannot grant access',async()=>{
  const session=await login();await purchase(session);
  await request('/payments/pay-a/approve',{session,body:{}});failure='unverified';
  assert.equal((await request('/payments/pay-a/complete',{session,body:{txid:TX}})).status,503);
  assert.equal(await count(),0);
});
test('completed payments grant exactly one access record without extending it on retries',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  const first=await request('/payments/pay-a/complete',{session,body:{txid:TX}});
  const second=await request('/payments/pay-a/complete',{session,body:{txid:TX}});
  assert.equal(first.status,200);assert.equal(second.status,200);
  assert.equal(first.body.entitlement.id,second.body.entitlement.id);
  assert.equal(first.body.entitlement.expires_at,second.body.entitlement.expires_at);
  assert.equal(await count(),1);assert.equal(calls.complete,1);
  assert.equal((await request('/intents',{session,body:{}})).status,409);
});
test('a lost completion response recovers from authoritative Pi state',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  failure='lost-completion';
  assert.equal((await request('/payments/pay-a/complete',{session,body:{txid:TX}})).status,503);
  assert.equal(await count(),0);failure=null;
  assert.equal((await request('/payments/pay-a/recover',{session,body:{}})).status,200);
  assert.equal(await count(),1);assert.equal(calls.complete,1);
});
test('mismatched transaction hashes cannot complete a payment',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  payments.get('pay-a').transaction={txid:TX,verified:true};
  assert.equal((await request('/payments/pay-a/complete',{session,body:{txid:'b'.repeat(64)}})).status,409);
  assert.equal(calls.complete,0);assert.equal(await count(),0);
});
test('confirmed pre-transaction cancellation closes the intent and permits a fresh one',async()=>{
  const session=await login();const {intent}=await purchase(session);
  await request('/payments/pay-a/approve',{session,body:{}});
  payments.get('pay-a').status.user_cancelled=true;
  assert.equal((await request('/payments/pay-a/recover',{session,body:{}})).status,409);
  const next=await request('/intents',{session,body:{}});
  assert.equal(next.status,201);assert.notEqual(next.body.id,intent.id);assert.equal(await count(),0);
});
test('session expiry and logout prevent further account access',async()=>{
  const session=await login();
  assert.equal((await request('/logout',{session,body:{}})).status,200);
  assert.equal((await request('/purchases',{session})).status,401);
  const next=await login();
  await db.query('UPDATE relay_sessions SET expires_at=0');
  assert.equal((await request('/purchases',{session:next})).status,401);
});
test('Pi payment permission comes from /me rather than client scopes',async()=>{
  scopes=['username'];
  const session=await login();
  const response=await request('/intents',{session,body:{scopes:['payments']}});
  assert.equal(response.status,403);
  assert.equal(response.body.code,'PAYMENT_PERMISSION_REQUIRED');
});
test('simultaneous completion requests grant access once',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  const results=await Promise.all([request('/payments/pay-a/complete',{session,body:{txid:TX}}),
    request('/payments/pay-a/complete',{session,body:{txid:TX}})]);
  assert.ok(results.every(result=>result.status===200));
  assert.equal(results[0].body.entitlement.id,results[1].body.entitlement.id);
  assert.equal(await count(),1);
});
test('price and recipient stay frozen when operator configuration changes',async()=>{
  const session=await login();await purchase(session);
  config.price='25000000';config.merchant='replacement-merchant';
  assert.equal((await request('/payments/pay-a/approve',{session,body:{}})).status,200);
  assert.equal((await request('/payments/pay-a/complete',{session,body:{txid:TX}})).status,200);
  assert.equal(await count(),1);
});
test('a transaction hash cannot fund a second access record',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  await request('/payments/pay-a/complete',{session,body:{txid:TX}});
  await db.query('UPDATE relay_entitlements SET expires_at=0');
  await purchase(session,'pay-b');await request('/payments/pay-b/approve',{session,body:{}});
  assert.equal((await request('/payments/pay-b/complete',{session,body:{txid:TX}})).status,409);
  assert.equal(await count(),1);
  assert.equal((await db.query("SELECT state FROM relay_payments WHERE id='pay-b'")).rows[0].state,'approved');
});
test('one-time pairing binds a signed activation to its local public key',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  await request('/payments/pay-a/complete',{session,body:{txid:TX}});
  const pairing=await request('/devices/pairing',{session,body:{}});
  assert.equal(pairing.status,201);assert.match(pairing.body.code,/^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}$/);
  const deviceKeys=generateKeyPairSync('ed25519');
  const publicKey=deviceKeys.publicKey.export({format:'der',type:'spki'}).toString('base64');
  const claim=await machine('/devices/claim',{code:pairing.body.code,publicKey,name:'Desk PC'});
  assert.equal(claim.status,201);assert.equal(claim.body.device.name,'Desk PC');assert.equal(typeof claim.body.token,'string');
  assert.equal((await machine('/devices/claim',{code:pairing.body.code,publicKey,name:'Replay'})).status,404);
  const status=await machine('/devices/status',{token:claim.body.token});
  assert.deepEqual(status.body,{active:true,revoked:false,expiresAt:claim.body.expiresAt});
  const list=await request('/devices',{session});assert.equal(list.body.devices.length,1);
  await request(`/devices/${claim.body.device.id}/revoke`,{session,body:{}});
  const revoked=await machine('/devices/status',{token:claim.body.token});
  assert.equal(revoked.body.active,false);assert.equal(revoked.body.revoked,true);
});
test('expired and malformed pairing codes cannot register a device',async()=>{
  const session=await login();await purchase(session);await request('/payments/pay-a/approve',{session,body:{}});
  await request('/payments/pay-a/complete',{session,body:{txid:TX}});
  assert.equal((await machine('/devices/claim',{code:'WRONG-CODE',publicKey:PUBLIC_KEY,name:'PC'})).status,404);
  const pairing=await request('/devices/pairing',{session,body:{}});
  await db.query('UPDATE relay_pairings SET expires_at=0');
  assert.equal((await machine('/devices/claim',{code:pairing.body.code,publicKey:PUBLIC_KEY,name:'PC'})).status,404);
});

for(const timing of ['before the run','during drafting']) {
  test(`the workspace enforces a storefront device revocation ${timing} without reloading`,async t=>{
    const session=await login();await purchase(session);
    assert.equal((await request('/payments/pay-a/approve',{session,body:{}})).status,200);
    assert.equal((await request('/payments/pay-a/complete',{session,body:{txid:TX}})).status,200);
    const pairing=await request('/devices/pairing',{session,body:{}});
    assert.equal(pairing.status,201);
    const store=openStore();t.after(()=>store.close());
    const activation=createActivation(store,{commerceOrigin:base,publicKey:PUBLIC_KEY,kid:config.signingKeys.kid});
    const device=await activation.claim(pairing.body.code,'Test desk');
    assert.equal(device.active,true);
    const revoke=async()=>assert.equal((await request(`/devices/${device.deviceId}/revoke`,{session,body:{}})).status,200);
    let modelCalls=0;
    const service=createService(store,{async draft(invoices){
      modelCalls++;
      if(timing==='during drafting')await revoke();
      return invoices.map(({id})=>({invoiceId:id,question:'Could you share an update?'}));
    }},activation);
    const input=service.importCsv({name:'Invoices.csv',content:sampleCsv()});
    const grant=service.grant({inputIds:[input.id],tools:['read_invoices','draft_reminders']});
    if(timing==='before the run')await revoke();
    await assert.rejects(service.run({grantId:grant.id,mode:'local-model'}),{code:'ACTIVATION_REQUIRED'});
    const snapshot=service.snapshot();
    assert.equal(snapshot.drafts.length,0);
    assert.equal(modelCalls,timing==='before the run'?0:1);
    assert.equal(snapshot.grants[0].used_runs,modelCalls);
    assert.deepEqual(snapshot.runs.map(run=>run.state),timing==='before the run'?[]:['blocked']);
    assert.equal(activation.status().revoked,true);
  });
}


test('the public shared sample brief compares every hosted bot without an account',async()=>{
  const first=await request('/sample');
  assert.equal(first.status,200);
  assert.equal(first.body.id,'shared-studio-sample-v1');
  assert.equal(first.body.title,'Shared studio sample brief');
  assert.equal(first.body.today,'2026-12-17');
  assert.match(first.body.basis,/Deterministic server-side template composition/i);
  assert.match(first.body.basis,/excludes network and Pi checkout/i);
  const expected={
    'follow-up-desk':['Follow-up Desk','1.25',2,'Invoice INV-101'],
    'recap-desk':['Recap Desk','0.75',3,'Decision: Launch the new pricing page'],
    'support-reply-desk':['Support Reply Desk','1',2,'Ticket T-101'],
    'prospect-brief-desk':['Prospect Brief Desk','1.6',2,'Prospect: Studio North']
  };
  assert.equal(first.body.comparisons.length,4);
  for(const [id,[title,price,itemCount,content]] of Object.entries(expected)) {
    const item=first.body.comparisons.find(entry=>entry.id===id);
    assert.ok(item,`missing sample comparison ${id}`);
    assert.equal(item.title,title);
    assert.equal(item.author,'Handoff');
    assert.equal(item.price,price);
    assert.equal(item.itemCount,itemCount);
    assert.equal(item.quality.passed,3);
    assert.equal(item.quality.total,3);
    assert.equal(item.quality.checks.length,3);
    assert.ok(item.quality.checks.every(check=>check.passed===true));
    assert.ok(Number.isInteger(item.delivery_ms)&&item.delivery_ms>=0);
    assert.equal(item.report.today,'2026-12-17');
    assert.ok(item.content.includes(content));
  }
  assert.equal(await count(),0);
  assert.equal(Number((await db.query('SELECT count(*) AS count FROM relay_deliverables')).rows[0].count),0);
});

test('a verified purchase settlement records its first completed-work version',async()=>{
  const session=await login();
  const {id}=await purchase(session,'pay-deliverable');
  assert.equal((await request(`/payments/${id}/approve`,{session,body:{}})).status,200);
  const completed=await request(`/payments/${id}/complete`,{session,body:{txid:TX}});
  assert.equal(completed.status,200);
  const entitlement=completed.body.entitlement;
  const listed=await request('/purchases',{session});
  assert.equal(listed.status,200);
  assert.equal(listed.body.deliverables.length,1);
  const [deliverable]=listed.body.deliverables;
  assert.equal(deliverable.entitlement_id,entitlement.id);
  assert.equal(deliverable.agent,'follow-up-desk');
  assert.equal(deliverable.source,'shared-studio-sample-v1');
  assert.equal(deliverable.version,1);
  assert.equal(deliverable.request,'');
  assert.match(deliverable.content,/Invoice INV-101/);
  assert.equal(deliverable.quality.passed,3);
  assert.equal(deliverable.quality.total,3);
  assert.ok(Number.isInteger(deliverable.delivery_ms)&&deliverable.delivery_ms>=0);
  assert.equal((await request(`/payments/${id}/complete`,{session,body:{txid:TX}})).status,200);
  assert.equal(Number((await db.query('SELECT count(*) AS count FROM relay_deliverables')).rows[0].count),1);
});

test('existing access records receive a first completed-work version on demand',async()=>{
  const session=await login();
  await purchase(session,'pay-historical');
  await request('/payments/pay-historical/approve',{session,body:{}});
  await request('/payments/pay-historical/complete',{session,body:{txid:TX}});
  await db.query('DELETE FROM relay_deliverables');
  const listed=await request('/purchases',{session});
  assert.equal(listed.status,200);
  assert.equal(listed.body.deliverables.length,1);
  assert.equal(listed.body.deliverables[0].version,1);
  assert.equal(listed.body.deliverables[0].agent,'follow-up-desk');
});

test('completed work can be reused and revised with accumulated history',async()=>{
  const session=await login();
  await purchase(session,'pay-reuse');
  await request('/payments/pay-reuse/approve',{session,body:{}});
  await request('/payments/pay-reuse/complete',{session,body:{txid:TX}});
  const initial=(await request('/purchases',{session})).body.deliverables[0];
  const reused=await request(`/deliverables/${initial.id}/reuse`,{session,body:{}});
  assert.equal(reused.status,201);
  assert.equal(reused.body.deliverable.version,2);
  assert.equal(reused.body.deliverable.request,'');
  assert.equal(reused.body.deliverable.content,initial.content);
  assert.equal(reused.body.deliverable.quality.passed,3);

  const revised=await request(`/deliverables/${reused.body.deliverable.id}/revise`,
    {session,body:{request:'  Add   a   friendlier opening line.  '}});
  assert.equal(revised.status,201);
  assert.equal(revised.body.deliverable.version,3);
  assert.equal(revised.body.deliverable.request,'Add a friendlier opening line.');
  assert.match(revised.body.deliverable.content,/^Revision request \(v3\): Add a friendlier opening line\.\n\nInvoice INV-101/);
  assert.equal(revised.body.deliverable.quality.passed,3);

  const second=await request(`/deliverables/${revised.body.deliverable.id}/revise`,
    {session,body:{request:'Keep the invoice amount.'}});
  assert.equal(second.status,201);
  assert.equal(second.body.deliverable.version,4);
  assert.match(second.body.deliverable.content,/Revision request \(v3\): Add a friendlier opening line\./);
  assert.match(second.body.deliverable.content,/Revision request \(v4\): Keep the invoice amount\./);

  const reset=await request(`/deliverables/${second.body.deliverable.id}/reuse`,{session,body:{}});
  assert.equal(reset.status,201);
  assert.equal(reset.body.deliverable.version,5);
  assert.equal(reset.body.deliverable.request,'');
  assert.equal(reset.body.deliverable.content,initial.content);
  assert.doesNotMatch(reset.body.deliverable.content,/Revision request/);

  const afterReset=await request(`/deliverables/${reset.body.deliverable.id}/revise`,
    {session,body:{request:'Shorter greeting.'}});
  assert.equal(afterReset.status,201);
  assert.equal(afterReset.body.deliverable.version,6);
  assert.doesNotMatch(afterReset.body.deliverable.content,/Add a friendlier opening line/);
  assert.match(afterReset.body.deliverable.content,/^Revision request \(v6\): Shorter greeting\.\n\nInvoice INV-101/);

  const listed=await request('/purchases',{session});
  assert.deepEqual(listed.body.deliverables.map(item=>item.version).sort((a,b)=>a-b),[1,2,3,4,5,6]);
  assert.equal(listed.body.deliverables.find(item=>item.version===6).content,afterReset.body.deliverable.content);
});

test('completed work actions are account-owned, signed, and revision notes are validated',async()=>{
  const owner=await login();
  const other=await login(TOKEN_B);
  await purchase(owner,'pay-owned');
  await request('/payments/pay-owned/approve',{session:owner,body:{}});
  await request('/payments/pay-owned/complete',{session:owner,body:{txid:TX}});
  const [initial]=(await request('/purchases',{session:owner})).body.deliverables;
  assert.equal((await request('/purchases',{session:other})).body.deliverables.length,0);
  assert.equal((await request(`/deliverables/${initial.id}/reuse`,{session:other,body:{}})).body.code,'DELIVERABLE_NOT_FOUND');
  assert.equal((await request(`/deliverables/${initial.id}/revise`,{session:other,body:{request:'Change this.'}})).status,404);
  assert.equal((await request(`/deliverables/${initial.id}/reuse`)).status,401);
  assert.equal((await request(`/deliverables/${initial.id}/reuse`,{session:owner,body:{},headers:{'X-Handoff-CSRF':'wrong'}})).status,403);
  assert.equal((await request(`/deliverables/${initial.id}/revise`,{session:owner,body:{request:'Change this.'},headers:{'X-Handoff-CSRF':'wrong'}})).status,403);
  for(const bad of [undefined,'','ab','x'.repeat(281),'bad\u0000note',42]) {
    const response=await request(`/deliverables/${initial.id}/revise`,
      {session:owner,body:bad===undefined?{}:{request:bad}});
    assert.equal(response.status,400);
    assert.equal(response.body.code,'BAD_REVISION');
  }
  assert.equal((await request('/deliverables/missing-id/reuse',{session:owner,body:{}})).status,404);
  assert.equal(Number((await db.query('SELECT count(*) AS count FROM relay_deliverables')).rows[0].count),1);
});

test('completed-work versions stop at the per-hire limit',async()=>{
  const session=await login();
  await purchase(session,'pay-limit');
  await request('/payments/pay-limit/approve',{session,body:{}});
  await request('/payments/pay-limit/complete',{session,body:{txid:TX}});
  let current=(await request('/purchases',{session})).body.deliverables[0];
  for(let version=2;version<=20;version+=1) {
    const response=await request(`/deliverables/${current.id}/reuse`,{session,body:{}});
    assert.equal(response.status,201);
    assert.equal(response.body.deliverable.version,version);
    current=response.body.deliverable;
  }
  const refused=await request(`/deliverables/${current.id}/reuse`,{session,body:{}});
  assert.equal(refused.status,409);
  assert.equal(refused.body.code,'DELIVERY_VERSION_LIMIT');
  const revised=await request(`/deliverables/${current.id}/revise`,{session,body:{request:'One more change.'}});
  assert.equal(revised.status,409);
  assert.equal(revised.body.code,'DELIVERY_VERSION_LIMIT');
  assert.equal(Number((await db.query('SELECT count(*) AS count FROM relay_deliverables')).rows[0].count),20);
});
