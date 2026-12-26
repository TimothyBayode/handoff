import express from 'express';
import { fileURLToPath } from 'node:url';
import { commerceConfig, COMMERCE_PERMISSIONS } from './commerce/config.js';
import { createCommerceApp } from './commerce/app.js';
import { createDevPreview, devPreviewEnabled } from './commerce/dev-preview.js';
import { openCommerceDatabase } from './commerce/database.js';
import { openEmbeddedCommerceDatabase } from './commerce/embedded.js';
import { localFrontendPolicy } from './frontend-policy.js';

if (process.env.VERCEL) throw new Error('Use the packaged commerce function on Vercel.');
const config = commerceConfig();
const origin = new URL(config.origin);
if (origin.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(origin.hostname)) {
  throw new Error('The development storefront needs an HTTP loopback origin.');
}
// Vite forwards the browser's Host and Origin. Trust only its loopback URLs here.
for (const host of ['localhost', '127.0.0.1', '[::1]']) config.origins.add(`http://${host}:3000`);
const previewEnabled = devPreviewEnabled();
const db = !config.authEnabled && !previewEnabled ? undefined : config.databaseUrl
  ? await openCommerceDatabase(config) : await openEmbeddedCommerceDatabase(config.pgliteDir);
const preview = previewEnabled && db ? createDevPreview({database: db, config}) : null;
if (preview) {
  const summary = await preview.prepare();
  console.log(`Handoff preview account ready: ${summary.hires} hires, ${summary.pending} pending checkout, ${summary.devices} devices.`);
}
const frontendDir = fileURLToPath(new URL('../frontend/out/', import.meta.url));
const policy = localFrontendPolicy(frontendDir, [], { piAuth: config.authEnabled });
const app = express();
app.disable('x-powered-by');
app.use((_req,res,next) => {
  res.set({'Content-Security-Policy':policy,'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer','Permissions-Policy':COMMERCE_PERMISSIONS});
  next();
});
app.use('/api/commerce',createCommerceApp({config,database:db,
  ...(preview ? {previewSession: preview.session} : {})}));
// The local workspace page is served only by the loopback runtime, not the hosted storefront preview.
app.use('/workspace', (_req,res) => res.status(404).type('text/plain').send('The local workspace page is served by the local runtime, not the storefront.'));
app.use(express.static(frontendDir,{extensions:['html']}));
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
const server = app.listen(Number(origin.port || 80), origin.hostname === '[::1]' ? '::1' : '127.0.0.1',
  () => console.log(`Handoff storefront: ${config.origin}`));
for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => server.close(async () => {
  await db?.close();
  process.exit(0);
}));
