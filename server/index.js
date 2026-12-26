import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { openStore } from './store.js';
import { createApp } from './app.js';
import { createModel } from './model.js';
import { createActivation } from './activation.js';
import { handoffSetting as setting } from './settings.js';

if (process.env.VERCEL) throw new Error('The local runtime cannot run on Vercel. Deploy the catalogue build instead.');
process.umask(0o077);
const port = Number(setting('PORT') || 4310);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('HANDOFF_PORT must be between 1024 and 65535.');
let databasePath = setting('DB') || 'data/handoff.db';
if (basename(databasePath) === 'handoff.db' && !existsSync(databasePath)) {
  const previousDatabase = join(dirname(databasePath), 'relay.db');
  if (existsSync(previousDatabase)) databasePath = previousDatabase;
}
const store = openStore(databasePath);
const model = createModel({ url: setting('MODEL_URL'), name: setting('MODEL_NAME') });
const activation = createActivation(store, { commerceOrigin: setting('COMMERCE_ORIGIN'),
  publicKey: setting('ENTITLEMENT_PUBLIC_KEY'), kid: setting('ENTITLEMENT_KID') });
const { app, service } = createApp({ store, model, activation,
  embedOrigins: (setting('EMBED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean) });
const server = app.listen(port, setting('HOST') || '127.0.0.1', () => {
  console.log(`Handoff workspace: http://127.0.0.1:${port}`);
  console.log(`Handoff workspace UI: http://127.0.0.1:${port}/workspace/`);
  console.log(model.configured ? 'Local model configured; check availability in the workspace.' : 'Template workflow available. No model configured.');
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  service.stop();
  server.close(() => { store.close(); process.exit(0); });
});
