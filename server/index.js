import { createApp } from './app.js';
import { handoffSetting as setting } from './settings.js';

if (process.env.VERCEL) throw new Error('The static preview server cannot run on Vercel. Deploy the hosted build instead.');
const port = Number(setting('PORT') || 4310);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('HANDOFF_PORT must be between 1024 and 65535.');
const { app } = createApp({
  embedOrigins: (setting('EMBED_ORIGINS') || '').split(',').map(value => value.trim()).filter(Boolean),
});
const server = app.listen(port, setting('HOST') || '127.0.0.1', () => {
  console.log(`Handoff static preview: http://127.0.0.1:${port}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  server.close(() => process.exit(0));
});
