import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const configured = process.env.HANDOFF_WORKSPACE_URL || `http://127.0.0.1:${process.env.HANDOFF_PORT || '4310'}`;
let base;
try {
  const url = new URL(configured);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.origin !== configured.replace(/\/$/, '')) throw new Error('origin');
  base = url.origin;
} catch {
  console.error('Set HANDOFF_WORKSPACE_URL to the local workspace origin, such as http://127.0.0.1:4310.');
  process.exit(1);
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(base + path, { redirect: 'error', ...options });
  } catch {
    throw new Error('The local workspace did not respond. Start it with npm start and try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = typeof body?.error === 'string' ? body.error : 'The local workspace refused this request.';
    throw new Error(body?.code ? `${detail} (${body.code})` : detail);
  }
  return { body, response };
}

const lines = createInterface({ input, output });
try {
  const bootstrap = await request('/api/bootstrap', { headers: { Accept: 'application/json' } });
  const cookie = bootstrap.response.headers.getSetCookie()
    .map(value => value.split(';')[0])
    .find(value => value.startsWith('handoff_local='));
  const csrf = typeof bootstrap.body?.csrf === 'string' ? bootstrap.body.csrf : '';
  if (!cookie || !csrf) throw new Error('The local workspace did not open a session.');
  const code = (await lines.question('Pairing code: ')).trim();
  if (!code) throw new Error('Enter the pairing code from My Hires.');
  const answer = (await lines.question('Device name [My Handoff device]: ')).trim();
  const name = answer || 'My Handoff device';
  const claimed = await request('/api/activation/claim', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Origin: base,
      Cookie: cookie,
      'X-Handoff-CSRF': csrf,
    },
    body: JSON.stringify({ code, name }),
  });
  const status = claimed.body;
  if (status?.active !== true) throw new Error('The device activation was not accepted.');
  const expiry = Number.isFinite(status.expiresAt)
    ? ` until ${new Date(status.expiresAt).toISOString()}`
    : '';
  console.log(`Device activated for ${status.agent ?? 'the hosted bot'}${expiry}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Device activation did not finish.');
  process.exitCode = 1;
} finally {
  lines.close();
}
