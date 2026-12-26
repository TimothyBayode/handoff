import test from 'node:test';
import assert from 'node:assert/strict';
import {commerceConfig} from '../server/commerce/config.js';
import {openCommerceDatabase,tlsForUrl,connectionStringForTls} from '../server/commerce/database.js';
import {isPiAddress} from '../shared/pi-address.js';
import {verifiedAmount} from '../server/commerce/payments.js';
import {piAuthPreflight} from '../scripts/check-pi-auth.mjs';

const merchant = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const configured = {HANDOFF_PI_AUTH_ENABLED:'1',HANDOFF_PI_CHECKOUT_ENABLED:'1',HANDOFF_SESSION_SECRET:'x'.repeat(32),
  HANDOFF_PI_API_KEY:'fixture-server-key',HANDOFF_PI_MERCHANT_ADDRESS:merchant,HANDOFF_PI_PRICE:'1.25'};

test('commerce defaults to disabled Testnet features',()=>{
  const config=commerceConfig({});
  assert.equal(config.authEnabled,false);
  assert.equal(config.checkoutEnabled,false);
  assert.equal(config.network,'Pi Testnet');
});
test('merchant addresses require a StrKey checksum',()=>{
  assert.equal(isPiAddress(merchant),true);
  assert.equal(isPiAddress(merchant.slice(0,-1)+'A'),false);
  assert.throws(()=>commerceConfig({...configured,HANDOFF_PI_MERCHANT_ADDRESS:merchant.slice(0,-1)+'A'}));
});
test('checkout follows the configured network and Pi mode',()=>{
  assert.equal(commerceConfig(configured).price,'12500000');
  const mainnet=commerceConfig({...configured,HANDOFF_PI_NETWORK:'Pi Network',HANDOFF_PI_SANDBOX:'0'});
  assert.equal(mainnet.network,'Pi Network');
  assert.equal(mainnet.checkoutEnabled,true);
  assert.equal(mainnet.sandbox,false);
  assert.equal(commerceConfig({...configured,HANDOFF_PI_PRICE:''}).checkoutEnabled,true);
  for(const change of [{HANDOFF_PI_NETWORK:'Pi Network'},{HANDOFF_PI_AUTH_ENABLED:'0'},
    {HANDOFF_PI_API_KEY:''},{HANDOFF_SESSION_SECRET:'short'},{HANDOFF_PI_SANDBOX:'yes'},{HANDOFF_PI_SANDBOX:'0'}]) {
    assert.throws(()=>commerceConfig({...configured,...change}));
  }
});
test('hosted bot overrides are configured with operator prices only for supported workflows',()=>{
  const bot={id:'recap-desk',title:'Recap Desk',description:'Writes recaps.',category:'Writing & Content',author:'Handoff',price:'0.75'};
  const config=commerceConfig({...configured,HANDOFF_HOSTED_AGENTS:JSON.stringify([bot])});
  assert.deepEqual(config.hostedAgents,[{...bot,price:'7500000'}]);
  for(const change of [
    {HANDOFF_HOSTED_AGENTS:'not-json'},
    {HANDOFF_HOSTED_AGENTS:'{}'},
    {HANDOFF_HOSTED_AGENTS:JSON.stringify([{...bot,id:'Bad Id'}])},
    {HANDOFF_HOSTED_AGENTS:JSON.stringify([{...bot,id:'meeting-notes'}])},
    {HANDOFF_HOSTED_AGENTS:JSON.stringify([{...bot,price:'0'}])},
    {HANDOFF_HOSTED_AGENTS:JSON.stringify([{...bot,price:1.25}])},
    {HANDOFF_HOSTED_AGENTS:JSON.stringify([bot,bot])},
    {HANDOFF_HOSTED_AGENTS:JSON.stringify([{...bot,title:''}])},
  ]) assert.throws(()=>commerceConfig({...configured,...change}),error=>error.code==='BAD_CONFIG');
});

test('legacy commerce settings work and explicit Handoff settings take precedence',()=>{
  const legacy=Object.fromEntries(Object.entries(configured).map(([key,value])=>[key.replace('HANDOFF_','RELAY_'),value]));
  assert.deepEqual(commerceConfig(legacy),commerceConfig(configured));
  assert.equal(commerceConfig({...legacy,HANDOFF_PI_CHECKOUT_ENABLED:'0'}).checkoutEnabled,false);
  assert.throws(()=>commerceConfig({...legacy,HANDOFF_PI_API_KEY:''}),error=>error.code==='BAD_CONFIG');
});
test('hosted AI provider settings require a complete HTTPS configuration',()=>{
  const ai={HANDOFF_AI_BASE_URL:'https://ai.example/v1',HANDOFF_AI_API_KEY:'fixture-ai-key',HANDOFF_AI_MODEL:'deepseek-chat'};
  const config=commerceConfig({...configured,...ai});
  assert.equal(config.aiEnabled,true);
  assert.equal(config.aiBaseUrl,'https://ai.example/v1');
  assert.equal(config.aiModel,'deepseek-chat');
  assert.equal(config.aiApiKey,'fixture-ai-key');
  assert.equal(commerceConfig({...configured,HANDOFF_JOB_RETENTION_DAYS:'7'}).jobRetentionDays,7);
  for(const change of [
    {...ai,HANDOFF_AI_BASE_URL:''},
    {...ai,HANDOFF_AI_MODEL:''},
    {...ai,HANDOFF_AI_BASE_URL:'http://ai.example/v1'},
    {...ai,HANDOFF_AI_BASE_URL:'https://user:pass@ai.example/v1'},
    {...ai,HANDOFF_AI_API_KEY:'short'},
    {...ai,HANDOFF_AI_MODEL:'bad\u0000model'},
    {HANDOFF_JOB_RETENTION_DAYS:'0'},
    {HANDOFF_JOB_RETENTION_DAYS:'999'},
  ]) assert.throws(()=>commerceConfig({...configured,...change}),error=>error.code==='BAD_CONFIG');
});
test('one-stroop amounts work while imprecise numbers are refused',()=>{
  assert.equal(verifiedAmount(0.0000001),'1');
  assert.equal(verifiedAmount(1.25),'12500000');
  assert.throws(()=>verifiedAmount(0.10000000000000002));
});
test('serverless storage fails closed without a persistent database',async()=>{
  await assert.rejects(openCommerceDatabase({databaseUrl:'',serverless:true}),error=>error.code==='NO_DATABASE');
});
test('managed Postgres uses TLS without letting sslmode override the decision',()=>{
  const remote='postgresql://u:p@example.com/db?sslmode=require&supa=pooler';
  const tls=tlsForUrl(remote);
  assert.deepEqual(tls,{rejectUnauthorized:true});
  const result=new URL(connectionStringForTls(remote,tls));
  assert.equal(result.searchParams.has('sslmode'),false);
  assert.equal(result.searchParams.get('supa'),'pooler');
  assert.equal(tlsForUrl('postgresql://u:p@localhost/db'),undefined);
  assert.equal(tlsForUrl('postgresql://u:p@example.com/db?sslmode=disable'),false);
  assert.deepEqual(tlsForUrl(remote,false),{rejectUnauthorized:false});
  const ca='-----BEGIN CERTIFICATE-----\nfixture\n-----END CERTIFICATE-----';
  assert.deepEqual(tlsForUrl(remote,true,ca),{rejectUnauthorized:true,ca});
  assert.deepEqual(tlsForUrl(remote,false,ca),{rejectUnauthorized:false,ca});
});

const hostedSignIn = {
  HANDOFF_COMMERCE_URL:'https://handoff.example', HANDOFF_PI_AUTH_ENABLED:'1',
  HANDOFF_PI_NETWORK:'Pi Network', HANDOFF_PI_SANDBOX:'0', HANDOFF_SESSION_SECRET:'x'.repeat(32),
  DATABASE_URL:'postgresql://fixture:fixture@database.example/handoff?sslmode=require'
};

test('hosted sign-in preflight uses the managed database URL and verified TLS without checkout',()=>{
  const setup = piAuthPreflight(hostedSignIn);
  assert.equal(setup.origin,'https://handoff.example');
  assert.equal(setup.network,'Pi Network');
  assert.deepEqual(setup.postgres.ssl,{rejectUnauthorized:true});
  assert.ok(!new URL(setup.postgres.connectionString).searchParams.has('sslmode'));
  assert.equal(piAuthPreflight({...hostedSignIn,HANDOFF_PI_NETWORK:'Pi Testnet',HANDOFF_PI_SANDBOX:'1'}).network,'Pi Testnet');
  assert.throws(()=>piAuthPreflight({...hostedSignIn,DATABASE_URL:''}),/persistent Postgres/);
  assert.throws(()=>piAuthPreflight({...hostedSignIn,HANDOFF_PI_AUTH_ENABLED:'0'}),/HANDOFF_PI_AUTH_ENABLED/);
});

test('hosted sign-in preflight refuses mixed Pi modes, checkout, and unverified TLS',()=>{
  assert.throws(()=>piAuthPreflight({...hostedSignIn,HANDOFF_PI_SANDBOX:'1'}),/sandbox mode/);
  assert.throws(()=>piAuthPreflight({...configured,HANDOFF_COMMERCE_URL:hostedSignIn.HANDOFF_COMMERCE_URL}),/checkout to be off/);
  assert.throws(()=>piAuthPreflight({...hostedSignIn,HANDOFF_PG_TLS_VERIFY:'0'}),/verified TLS/);
  for(const options of ['sslmode=disable','ssl=false','sslrootcert=path']) {
    assert.throws(()=>piAuthPreflight({...hostedSignIn,DATABASE_URL:`postgresql://fixture@database.example/handoff?${options}`}),/verified TLS/);
  }
});
