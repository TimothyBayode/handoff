import express from 'express';
import { timingSafeEqual, createHash } from 'node:crypto';
import { commerceConfig, COMMERCE_CSP, COMMERCE_PERMISSIONS } from './config.js';
import { openCommerceDatabase } from './database.js';
import { createPiClient } from './pi.js';
import { createAccounts } from './accounts.js';
import { createPayments } from './payments.js';
import { createCatalogue } from './agents.js';
import { sampleComparison } from './sample.js';
import { buildAskResponse } from './ask.js';
import { createJobs } from './jobs.js';
import { createDesktopLogins } from './desktop-login.js';
import { createModel } from '../model.js';
import { demand, HandoffError } from '../errors.js';

const safeEqual = (a,b) => typeof a === 'string' && timingSafeEqual(
  createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());

export function createCommerceApp({config = commerceConfig(), database, pi = createPiClient({apiKey:config.apiKey}), previewSession = null} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('case sensitive routing',true);
  app.set('trust proxy',config.serverless ? 1 : false);
  const secure = config.origin.startsWith('https:');
  const cookieName = secure ? '__Host-relay_commerce' : 'relay_commerce';
  let initialization;
  async function services() {
    if (!initialization) initialization = (async () => {
      const db = database || await openCommerceDatabase(config);
      const catalogue = createCatalogue(db, config);
      const accounts = createAccounts(db,pi,config);
      const model = createModel({url:config.aiBaseUrl,apiKey:config.aiApiKey,name:config.aiModel});
      return {db,catalogue,accounts,
        payments:createPayments(db,pi,config,catalogue),
        jobs:createJobs(db,model,config,catalogue),
        desktopLogins:createDesktopLogins(db,config,accounts)};
    })().catch(error => { initialization = null; throw error; });
    return initialization;
  }
  let databaseCheck;
  async function databaseStatus() {
    if (!database && !config.databaseUrl) return {ready:false};
    if (databaseCheck && Date.now() - databaseCheck.at < 15_000) return databaseCheck.value;
    let value;
    try {
      const {db} = await services();
      await db.query('SELECT 1');
      value = {ready:true};
    } catch (error) {
      const code = typeof error?.code === 'string' ? error.code : error?.name || 'UNKNOWN';
      let host = 'unparsable';
      try { host = new URL(config.databaseUrl).host; } catch { /* Keep the fallback. */ }
      console.error('Commerce database check failed:', code, host, String(error?.message || '').slice(0, 200));
      value = {ready:false};
    }
    databaseCheck = {at:Date.now(), value};
    return value;
  }
  function tokenFrom(req) {
    const bearer = req.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1] || null;
    const fromCookie = req.get('cookie')?.split(';').map(value=>value.trim())
      .find(value=>value.startsWith(cookieName+'='))?.slice(cookieName.length+1) || null;
    if (previewSession) return fromCookie || bearer;
    return req.get('authorization') ? bearer : fromCookie;
  }
  function cookie(token,seconds = 3600) {
    // Pi Browser can frame the app from a PiNet origin, which makes this cookie cross-site.
    // SameSite=Lax would then be withheld and the confirmed session would look empty.
    const sameSite = secure ? 'None' : 'Lax';
    return `${cookieName}=${token}; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=${seconds}${secure?'; Secure':''}`;
  }
  app.use((req,res,next) => {
    res.set({'Cache-Control':'no-store','Content-Security-Policy':COMMERCE_CSP,
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':COMMERCE_PERMISSIONS});
    try {
      demand([...config.origins].some(origin => new URL(origin).host === req.get('host')),
        'HOST_DENIED','This host cannot access Handoff accounts.',403);
      const origin = req.get('origin');
      demand(!origin || config.origins.has(origin),'ORIGIN_DENIED','This origin cannot access Handoff accounts.',403);
      demand(req.get('sec-fetch-site') !== 'cross-site',
        'ORIGIN_DENIED','Cross-site account requests are not allowed.',403);
      if (!['GET','HEAD'].includes(req.method)) {
        demand(config.origins.has(origin),'ORIGIN_REQUIRED','A same-origin request is required.',403);
        demand(req.is('application/json'),'JSON_REQUIRED','Send a JSON request.',415);
      }
      next();
    } catch (error) { next(error); }
  });
  // Uploads are JSON strings capped at 256 KB by the job runner; keep room for escaping.
  app.use(express.json({limit:'400kb',strict:true}));
  app.use((req,_res,next) => {
    if (!['GET','HEAD'].includes(req.method) && (!req.body || Array.isArray(req.body))) return next(new HandoffError('BAD_BODY','Send a JSON object.'));
    next();
  });
  app.get('/config',async (_req,res) => {
    const storageReady=Boolean(database||config.databaseUrl);
    const authReady=config.authEnabled&&storageReady;
    const health=authReady?await databaseStatus():{ready:false};
    const checkoutReady=config.checkoutEnabled&&authReady&&health.ready;
    const jobsReady=config.aiEnabled&&authReady&&health.ready;
    res.json({authEnabled:authReady,databaseReady:health.ready,checkoutEnabled:checkoutReady,
      jobsEnabled:jobsReady,aiEnabled:config.aiEnabled,network:config.network,
      sandbox:config.sandbox,price:checkoutReady?config.price:null});
  });
  app.get('/agents',async (_req,res) => {
    res.json({agents:await (await services()).catalogue.list()});
  });
  app.get('/sample',async (_req,res) => {
    const {catalogue}=await services();
    res.json(sampleComparison(await catalogue.list()));
  });
  app.get('/session',async (req,res) => {
    const token = tokenFrom(req);
    if ((config.authEnabled || previewSession) && token) {
      const {accounts} = await services();
      const session = await accounts.session(token);
      if (session) return res.json({account:session.account,csrf:session.csrf,expires:session.expires});
    }
    // Development storefront only: mint a local preview session when no real session is present.
    if (previewSession) {
      const preview = await previewSession();
      res.set('Set-Cookie',cookie(preview.token,Math.max(1,Math.floor((preview.expires-Date.now())/1000))));
      return res.json({account:preview.account,csrf:preview.csrf,expires:preview.expires});
    }
    res.json({account:null});
  });
  app.post('/auth/pi',async (req,res) => {
    demand(config.authEnabled,'AUTH_DISABLED','Pi sign-in is not configured.',503);
    const {accounts} = await services();
    const result = await accounts.signIn(req.body.accessToken,req.ip);
    res.set('Set-Cookie',cookie(result.token,Math.max(1,Math.floor((result.expires-Date.now())/1000))));
    res.json(result);
  });
  app.post('/auth/desktop/start',async (req,res) => {
    const {desktopLogins} = await services();
    const started = await desktopLogins.start(req.ip);
    res.status(201).json({
      code:started.code,
      pollToken:started.pollToken,
      expiresAt:started.expiresAt,
      approvalUrl:`${config.origin}/auth/desktop/?code=${encodeURIComponent(started.code)}`,
    });
  });
  app.post('/auth/desktop/status',async (req,res) => {
    const {desktopLogins} = await services();
    const result = await desktopLogins.status(req.body.pollToken,req.ip);
    if (result.state === 'approved') {
      res.set('Set-Cookie',cookie(result.token,Math.max(1,Math.floor((result.expires-Date.now())/1000))));
    }
    res.json(result);
  });
  app.use((req,_res,next)=>{
    const known=['/logout','/purchases','/intents','/ask','/jobs','/auth/desktop/approve'].includes(req.path) ||
      /^\/jobs\/[A-Za-z0-9_-]{1,120}$/.test(req.path)||
      /^\/jobs\/[A-Za-z0-9_-]{1,120}\/drafts\/[A-Za-z0-9_-]{1,120}$/.test(req.path)||
      /^\/jobs\/[A-Za-z0-9_-]{1,120}\/export$/.test(req.path)||
      /^\/jobs\/[A-Za-z0-9_-]{1,120}\/exports\/[A-Za-z0-9_-]{1,120}$/.test(req.path)||
      /^\/payments\/[A-Za-z0-9_-]{1,120}\/(approve|complete|recover)$/.test(req.path);
    if(!known)return next(new HandoffError('NOT_FOUND','This account endpoint was not found.',404));
    next();
  });
  app.use(async (req,_res,next) => {
    const token = tokenFrom(req);
    demand(token,'SESSION_REQUIRED','Sign in with Pi to continue.',401);
    const {accounts} = await services();
    const session = await accounts.session(token);
    demand(session,'SESSION_REQUIRED','Sign in with Pi to continue.',401);
    if (!['GET','HEAD'].includes(req.method)) {
      const csrf = req.get('x-handoff-csrf') ?? req.get('x-relay-csrf');
      demand(safeEqual(csrf,session.csrf),'CSRF_DENIED','Reload or sign in again before continuing.',403);
    }
    req.commerceSession = session;
    req.commerceToken = token;
    next();
  });
  app.post('/logout',async (req,res) => {
    const {accounts} = await services();
    await accounts.logout(req.commerceToken);
    res.set('Set-Cookie',cookie('',0)).json({ok:true});
  });
  app.post('/auth/desktop/approve',async (req,res) => {
    const {desktopLogins} = await services();
    res.json(await desktopLogins.approve(req.commerceSession,req.body?.code,req.ip));
  });
  app.get('/purchases',async (req,res) => {
    const {db,payments} = await services();
    const accountId=req.commerceSession.account.id;
    const pending = await db.query(`SELECT id,payment_id,state,agent,network,amount_stroops,memo,created_at,expires_at
      FROM relay_intents WHERE account_id=$1 AND network=$2 AND state IN ('open','approved')
      ORDER BY created_at DESC LIMIT 20`,[accountId,config.network]);
    res.json({credits:await payments.credits(accountId),pending:pending.rows.map(row => ({
      ...row,created_at:Number(row.created_at),expires_at:Number(row.expires_at)
    }))});
  });
  app.post('/intents',async (req,res) => res.status(201).json(
    await (await services()).payments.intent(req.commerceSession,req.body?.agent ?? 'follow-up-desk')));
  app.get('/jobs',async (req,res) => {
    const {jobs} = await services();
    res.json({jobs:await jobs.list(req.commerceSession.account.id)});
  });
  app.post('/jobs',async (req,res) => {
    const {jobs} = await services();
    const idempotencyKey = req.get('idempotency-key') ?? req.body?.idempotencyKey;
    const result = await jobs.run(req.commerceSession,{
      agent:req.body?.agent,name:req.body?.name,content:req.body?.content,idempotencyKey
    });
    res.status(result.replayed ? 200 : 201).json(result);
  });
  app.get('/jobs/:id',async (req,res) => {
    const {jobs} = await services();
    res.json(await jobs.get(req.commerceSession.account.id,req.params.id));
  });
  app.patch('/jobs/:id/drafts/:draftId',async (req,res) => {
    const {jobs} = await services();
    res.json({draft:await jobs.review(req.commerceSession.account.id,req.params.id,req.params.draftId,req.body?.state)});
  });
  app.post('/jobs/:id/export',async (req,res) => {
    const {jobs} = await services();
    res.status(201).json(await jobs.export(req.commerceSession.account.id,req.params.id,req.body?.draftIds));
  });
  app.get('/jobs/:id/exports/:exportId',async (req,res) => {
    const {jobs} = await services();
    const record = await jobs.downloadExport(req.commerceSession.account.id,req.params.id,req.params.exportId);
    res.set('Content-Disposition',`attachment; filename="${record.filename}"`);
    res.type('text/plain').send(record.content);
  });
  app.post('/ask',async (req,res)=>{
    const {catalogue}=await services();
    res.json(buildAskResponse({message:req.body?.message,catalogue:await catalogue.list()}));
  });
  app.post('/payments/:id/approve',async (req,res) => res.json(await (await services()).payments.approve(req.params.id,req.commerceSession)));
  app.post('/payments/:id/complete',async (req,res) => res.json(await (await services()).payments.complete(req.params.id,req.body.txid,req.commerceSession)));
  app.post('/payments/:id/recover',async (req,res) => res.json(await (await services()).payments.recover(req.params.id,req.commerceSession)));
  app.use((_req,_res,next) => next(new HandoffError('NOT_FOUND','This account endpoint was not found.',404)));
  app.use((error,_req,res,_next) => {
    if (error instanceof HandoffError) return res.status(error.status).json({code:error.code,error:error.message});
    if (error.type === 'entity.parse.failed') return res.status(400).json({code:'BAD_JSON',error:'Send valid JSON.'});
    if (error.type === 'entity.too.large') return res.status(413).json({code:'TOO_LARGE',error:'The request is too large.'});
    if (error.code === '23505') return res.status(409).json({code:'ALREADY_RECORDED',error:'This purchase or transaction is already recorded.'});
    console.error('Commerce request failed:', typeof error?.code === 'string' ? error.code : error?.name || 'UNKNOWN',
      String(error?.message || '').slice(0, 240));
    res.status(503).json({code:'SERVICE_UNAVAILABLE',error:'The account service could not confirm this action. Check your purchase status before trying again.'});
  });
  return app;
}
