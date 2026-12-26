import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import handler from '../server/commerce/entry.js';
import {addCommerceFunction} from '../scripts/build-commerce.mjs';
import {deploymentConfig} from '../shared/frontend-policy.js';

const disabled = {authEnabled:false,databaseReady:false,checkoutEnabled:false,jobsEnabled:false,aiEnabled:false,network:'Pi Testnet',sandbox:true,price:null};
async function listen(t, handler) {
  const flags = {HANDOFF_PI_AUTH_ENABLED:'0',HANDOFF_PI_CHECKOUT_ENABLED:'0',
    HANDOFF_PI_NETWORK:'Pi Testnet',HANDOFF_PI_SANDBOX:'1',VERCEL:'',
    HANDOFF_AI_BASE_URL:'',HANDOFF_AI_API_KEY:'',HANDOFF_AI_MODEL:''};
  const keys=['HANDOFF_COMMERCE_URL', ...Object.keys(flags)];
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  const server=createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=`http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, flags, {HANDOFF_COMMERCE_URL:origin});
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    for(const key of keys) if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];
  });
  return origin;
}

test('Vercel commerce entry routes explicit paths without starting a workspace or database',async t=>{
  const origin=await listen(t,handler);
  const rewritten=await fetch(origin+'/api/commerce?relay_route=config');
  assert.equal(rewritten.status,200);
  assert.deepEqual(await rewritten.json(),disabled);
  assert.equal(rewritten.headers.get('cache-control'),'no-store');
  assert.equal(rewritten.headers.get('x-content-type-options'),'nosniff');
  const direct=await fetch(origin+'/api/commerce/session?relay_route=config');
  assert.deepEqual(await direct.json(),{account:null});
  for(const path of ['/api/commerce?relay_route=../../server/store.js',
    '/api/commerce?relay_route=config&relay_route=session','/api/workspace?relay_route=config']) {
    const blocked=await fetch(origin+path);
    assert.equal(blocked.status,404);
    assert.equal((await blocked.json()).code,'NOT_FOUND');
  }
});

test('the Vercel artifact runs a self-contained commerce function before the static fallback',async t=>{
  const output=await mkdtemp(join(tmpdir(),'handoff-function-'));
  t.after(()=>rm(output,{recursive:true,force:true}));
  const config=deploymentConfig();
  await addCommerceFunction(output,config);
  const route=config.routes[1];
  const match=new RegExp(route.src);
  assert.ok(match.test('/api/commerce/config'));
  assert.equal(match.test('/api/workspace'),false);
  assert.deepEqual([config.routes[0],...config.routes.slice(2)],deploymentConfig().routes);
  const directory=join(output,'functions/api/commerce.func');
  const metadata=JSON.parse(await readFile(join(directory,'.vc-config.json'),'utf8'));
  assert.deepEqual(metadata,{handler:'index.cjs',runtime:'nodejs24.x',launcherType:'Nodejs',maxDuration:60});
  assert.deepEqual((await readdir(directory)).sort(),['.vc-config.json',metadata.handler]);
  const artifact=join(directory,metadata.handler);
  assert.doesNotMatch(await readFile(artifact,'utf8'),/node:sqlite|@electric-sql\/pglite|data\/(handoff|relay)\.db/);
  const {default:packaged}=await import(pathToFileURL(artifact));
  const origin=await listen(t,(req,res)=>{
    const matching=match.exec(new URL(req.url,'http://localhost').pathname);
    if(!matching)return res.writeHead(404).end();
    req.url=route.dest.replace('$1',matching[1]);
    return packaged(req,res);
  });
  const response=await fetch(origin+'/api/commerce/config');
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),disabled);
  assert.equal((await fetch(origin+'/api/workspace')).status,404);
  assert.equal((await fetch(origin+'/api/commerce/purchases')).status,401);
  const external=await fetch(origin+'/api/commerce/auth/pi',{method:'POST',headers:{
    Origin:'https://untrusted.example','Content-Type':'application/json'},body:'{}'});
  assert.equal(external.status,403);
  assert.equal((await external.json()).code,'ORIGIN_DENIED');
});
