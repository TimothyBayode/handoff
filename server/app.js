import express from 'express';
import { fileURLToPath } from 'node:url';
import { HandoffError, demand } from './errors.js';
import { localFrontendPolicy } from './frontend-policy.js';
import { BUILT_IN_AGENTS } from './commerce/agents.js';
import { sampleComparison } from './commerce/sample.js';
import { formatAmount } from '../shared/invoices.js';

const defaultFrontendDir = fileURLToPath(new URL('../frontend/out/', import.meta.url));

export function createApp({ embedOrigins = [], frontendDir = defaultFrontendDir } = {}) {
  const app = express();
  app.disable('x-powered-by');
  const parents = embedOrigins.map(value => {
    const origin = new URL(value);
    demand(['https:', 'http:'].includes(origin.protocol) && origin.origin === value,
      'BAD_EMBED_ORIGIN', 'Embedding requires exact trusted HTTP origins.');
    return origin.origin;
  });
  const policy = localFrontendPolicy(frontendDir, parents);
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    });
    next();
  });
  const localCatalogue = BUILT_IN_AGENTS.map(({ id, title, description, category, author, price }) =>
    ({ id, title, description, category, author, price: formatAmount(price) }));
  app.get('/healthz', (_req, res) => res.json({ ok: true, mode: 'preview' }));
  app.get('/api/commerce/config', (_req, res) => res.json({
    authEnabled: false, databaseReady: false, checkoutEnabled: false,
    jobsEnabled: false, aiEnabled: false, network: 'Pi Testnet', sandbox: true, price: null,
  }));
  app.get('/api/commerce/session', (_req, res) => res.json({ account: null }));
  app.get('/api/commerce/agents', (_req, res) => res.json({ agents: localCatalogue }));
  app.get('/api/commerce/sample', (_req, res) => res.json(sampleComparison(localCatalogue)));
  app.use('/api', (_req, _res, next) => next(new HandoffError('NOT_FOUND', 'This endpoint was not found.', 404)));
  app.use(express.static(frontendDir, { extensions: ['html'] }));
  // Dynamic account detail URLs use the same pre-rendered shells in local previews.
  for (const [pattern, shell] of [
    [/^\/hires\/(?!detail\/?$)[A-Za-z0-9_-]+\/?$/, 'hires/detail/index.html'],
    [/^\/activity\/(?!detail\/?$)[A-Za-z0-9_-]+\/?$/, 'activity/detail/index.html'],
    [/^\/transactions\/(?!detail\/?$)[A-Za-z0-9_-]+\/?$/, 'transactions/detail/index.html'],
  ]) {
    app.get(pattern, (_req, res, next) => {
      res.sendFile(shell, { root: frontendDir }, error => {
        if (error && !res.headersSent) next(error.code === 'ENOENT' ? undefined : error);
      });
    });
  }
  app.use((_req, _res, next) => next(new HandoffError('NOT_FOUND', 'This page was not found.', 404)));
  app.use((error, _req, res, _next) => {
    if (error instanceof HandoffError) return res.status(error.status).json({ code: error.code, error: error.message });
    console.error('Handoff preview request failed:', error.name);
    res.status(500).json({ code: 'INTERNAL_ERROR', error: 'This action could not finish.' });
  });
  return { app };
}
