import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { openStore } from './store.js';
import { createApp } from './app.js';
import { createModel } from './model.js';

if (process.env.VERCEL) throw new Error('The local runtime cannot run on Vercel. Deploy the catalogue build instead.');
process.umask(0o077);
// Keep previous installations working when they still use the original settings or database.
const previousName = 'relay';
const setting = name => process.env[`HANDOFF_${name}`] ?? process.env[`${previousName.toUpperCase()}_${name}`];
const port = Number(setting('PORT') || 4310);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('HANDOFF_PORT must be between 1024 and 65535.');
let databasePath = setting('DB') || 'data/handoff.db';
if (basename(databasePath) === 'handoff.db' && !existsSync(databasePath)) {
  const previousDatabase = join(dirname(databasePath), `${previousName}.db`);
  if (existsSync(previousDatabase)) databasePath = previousDatabase;
}
const store = openStore(databasePath);
const model = createModel({ url: setting('MODEL_URL'), name: setting('MODEL_NAME') });
const { app, service } = createApp({ store, model,
  embedOrigins: (setting('EMBED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean) });
const server = app.listen(port, setting('HOST') || '127.0.0.1', () => {
  console.log(`Handoff workspace: http://127.0.0.1:${port}`);
  console.log(model.configured ? 'Local model configured; check availability in the workspace.' : 'Template workflow available. No model configured.');
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  service.stop();
  server.close(() => { store.close(); process.exit(0); });
});
