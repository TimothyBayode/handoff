import express from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createService } from './service.js';
import { createModel } from './model.js';
import { createActivation } from './activation.js';
import { HandoffError, demand } from './errors.js';
import { localFrontendPolicy } from './frontend-policy.js';
import { BUILT_IN_AGENTS } from './commerce/agents.js';
import { sampleComparison } from './commerce/sample.js';
import { formatAmount } from '../shared/invoices.js';

const defaultFrontendDir = fileURLToPath(new URL('../frontend/out/', import.meta.url));
const sharedDir = fileURLToPath(new URL('../shared/', import.meta.url));
const digest = value => createHash('sha256').update(value).digest('hex');

export function createApp({ store, model = createModel(), embedOrigins = [], frontendDir = defaultFrontendDir,
  activation = createActivation(store) }) {
  const service = createService(store, model, activation);
  const sessions = new Map();
  const app = express();
  app.disable('x-powered-by');
  const parents = embedOrigins.map(value => {
    const origin = new URL(value);
    demand(['https:', 'http:'].includes(origin.protocol) && origin.origin === value,
      'BAD_EMBED_ORIGIN', 'Embedding requires exact trusted HTTP origins.');
    return origin.origin;
  });
  const policy = localFrontendPolicy(frontendDir, parents);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    });
    try {
      const host = req.get('host') || '';
      const url = new URL(`http://${host}`);
      demand(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.host === host,
        'HOST_DENIED', 'Open Handoff through its loopback address.', 403);
      if (req.path.startsWith('/api/')) {
        const origin = req.get('origin');
        demand(!origin || origin === `http://${host}`, 'ORIGIN_DENIED', 'This origin cannot access the workspace.', 403);
        demand(req.get('sec-fetch-site') !== 'cross-site', 'ORIGIN_DENIED', 'Cross-site workspace requests are not allowed.', 403);
        if (!['GET', 'HEAD'].includes(req.method)) {
          demand(origin === `http://${host}`, 'ORIGIN_REQUIRED', 'A same-origin request is required.', 403);
          demand(req.is('application/json'), 'JSON_REQUIRED', 'Send a JSON request.', 415);
        }
      }
      next();
    } catch (error) { next(error); }
  });
  app.get('/healthz', (_req, res) => res.json({ ok: true, mode: 'local' }));
  // The local workspace serves the built-in hosted bot catalogue read-only.
  const localCatalogue = BUILT_IN_AGENTS.map(({ id, title, description, category, author, price }) =>
    ({ id, title, description, category, author, price: formatAmount(price) }));
  app.get('/api/commerce/agents', (_req, res) => res.json({ agents: localCatalogue }));
  app.get('/api/commerce/sample', (_req, res) => res.json(sampleComparison(localCatalogue)));
  app.get('/api/bootstrap', (req, res) => {
    const now = Date.now();
    for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
    const cookie = req.get('cookie')?.match(/(?:^|;\s*)handoff_local=([a-f0-9]{64})(?:;|$)/)?.[1];
    let session = cookie ? sessions.get(digest(cookie)) : null;
    if (!session) {
      demand(sessions.size < 100, 'SESSION_LIMIT', 'Too many workspace sessions. Try again later.', 429);
      const token = randomBytes(32).toString('hex');
      session = { csrf: randomBytes(24).toString('hex'), expires: now + 3_600_000 };
      sessions.set(digest(token), session);
      res.set('Set-Cookie', `handoff_local=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=3600`);
    }
    res.json({ csrf: session.csrf, mode: 'local', model: { configured: model.configured, name: model.name },
      activation: activation.status(),
      ...service.snapshot() });
  });
  app.use('/api', (req, _res, next) => {
    try {
      const cookie = req.get('cookie')?.match(/(?:^|;\s*)handoff_local=([a-f0-9]{64})(?:;|$)/)?.[1];
      const session = cookie ? sessions.get(digest(cookie)) : null;
      demand(session && session.expires > Date.now(), 'SESSION_REQUIRED', 'Reload Handoff to open a workspace session.', 401);
      if (!['GET', 'HEAD'].includes(req.method)) {
        const csrf = req.get('x-handoff-csrf') ?? req.get('x-relay-csrf');
        demand(csrf === session.csrf, 'CSRF_DENIED', 'Reload Handoff before continuing.', 403);
      }
      next();
    } catch (error) { next(error); }
  });
  app.use('/api', express.json({ limit: '300kb', strict: true }));
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && (!req.body || Array.isArray(req.body))) {
      return next(new HandoffError('BAD_BODY', 'Send a JSON object.'));
    }
    next();
  });
  app.get('/api/workspace', (_req, res) => res.json({ ...service.snapshot(), activation: activation.status() }));
  app.get('/api/model', async (_req, res) => res.json(await model.health()));
  app.get('/api/activation', async (_req, res) => res.json(await activation.sync()));
  app.post('/api/activation/claim', async (req, res) => res.status(201).json(await activation.claim(req.body.code, req.body.name)));
  app.post('/api/imports', (req, res) => res.status(201).json(service.importCsv(req.body)));
  app.post('/api/grants', (req, res) => res.status(201).json(service.grant(req.body)));
  app.post('/api/grants/:id/revoke', (req, res) => { service.revoke(req.params.id); res.json({ ok: true }); });
  app.post('/api/runs', async (req, res) => res.status(201).json(await service.run(req.body)));
  app.patch('/api/drafts/:id', (req, res) => { service.review(req.params.id, req.body.state); res.json({ ok: true }); });
  app.post('/api/exports', (req, res) => res.status(201).json(service.exportDrafts(req.body)));
  app.get('/api/exports/:id', (req, res) => {
    const record = service.download(req.params.id);
    const filename = record.filename || `handoff-follow-ups-${record.id}.txt`;
    res.set('Content-Disposition', `attachment; filename="${filename}"`);
    res.type('text/plain').send(record.content);
  });
  app.use('/api', (_req, _res, next) => next(new HandoffError('NOT_FOUND', 'This endpoint was not found.', 404)));
  app.use('/shared', express.static(sharedDir));
  app.use(express.static(frontendDir, { extensions: ['html'] }));
  // Dynamic hire detail URLs use the same pre-rendered account shell.
  app.get(/^\/hires\/(?!detail\/?$)[A-Za-z0-9_-]+\/?$/, (_req, res, next) => {
    res.sendFile('hires/detail/index.html', { root: frontendDir }, error => {
      if (error && !res.headersSent) next(error.code === 'ENOENT' ? undefined : error);
    });
  });
  // Dynamic activity detail URLs use the same pre-rendered account shell.
  app.get(/^\/activity\/(?!detail\/?$)[A-Za-z0-9_-]+\/?$/, (_req, res, next) => {
    res.sendFile('activity/detail/index.html', { root: frontendDir }, error => {
      if (error && !res.headersSent) next(error.code === 'ENOENT' ? undefined : error);
    });
  });
  // Dynamic transaction detail URLs use the same pre-rendered account shell.
  app.get(/^\/transactions\/(?!detail\/?$)[A-Za-z0-9_-]+\/?$/, (_req, res, next) => {
    res.sendFile('transactions/detail/index.html', { root: frontendDir }, error => {
      if (error && !res.headersSent) next(error.code === 'ENOENT' ? undefined : error);
    });
  });
  app.use((_req, _res, next) => next(new HandoffError('NOT_FOUND', 'This page was not found.', 404)));
  app.use((error, _req, res, _next) => {
    if (error instanceof HandoffError) return res.status(error.status).json({ code: error.code, error: error.message });
    if (error.type === 'entity.too.large') return res.status(413).json({ code: 'TOO_LARGE', error: 'Choose a smaller file.' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ code: 'BAD_JSON', error: 'Send valid JSON.' });
    console.error('Handoff request failed:', error.name);
    res.status(500).json({ code: 'INTERNAL_ERROR', error: 'This action could not finish.' });
  });
  return { app, service };
}
