import { demand, HandoffError } from '../errors.js';
import { parseAmount, formatAmount } from '../../shared/invoices.js';
import { isPiAddress } from '../../shared/pi-address.js';
import { providerEndpoint } from '../model.js';
import { handoffSetting } from '../settings.js';
import { BUILT_IN_AGENTS } from './agents.js';

const AGENT_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SUPPORTED_AGENT_IDS = new Set(BUILT_IN_AGENTS.map(agent => agent.id));

// Operators can override the listings and prices of hosted bots. Prices are
// fixed here, never accepted from the client.
function hostedAgents(value) {
  if (value === undefined || value.trim() === '') return [];
  let parsed;
  try { parsed = JSON.parse(value); } catch { parsed = null; }
  demand(Array.isArray(parsed) && parsed.length <= 50, 'BAD_CONFIG',
    'Set HANDOFF_HOSTED_AGENTS to a JSON array of at most 50 bots.');
  const ids = new Set();
  return parsed.map(agent => {
    demand(agent && typeof agent === 'object' && !Array.isArray(agent), 'BAD_CONFIG',
      'Each hosted bot must be a JSON object.');
    const { id, title, description, category, author, price } = agent;
    demand(typeof id === 'string' && AGENT_ID.test(id) && SUPPORTED_AGENT_IDS.has(id) && !ids.has(id),
      'BAD_CONFIG', 'Each hosted bot must use a supported agent id.');
    ids.add(id);
    for (const field of ['title', 'description', 'category', 'author']) {
      demand(typeof agent[field] === 'string' && agent[field].trim() !== '' &&
        agent[field].length <= 200, 'BAD_CONFIG',
        'Each hosted bot needs a title, description, category, and author of at most 200 characters.');
    }
    demand(typeof price === 'string', 'BAD_CONFIG',
      'Each hosted bot needs a Pi price as a decimal string.');
    let stroops = null;
    try { stroops = parseAmount(price); } catch { /* Reported below. */ }
    demand(stroops, 'BAD_CONFIG',
      'Each hosted bot needs a Pi price greater than zero with at most seven decimals.');
    return { id, title: title.trim(), description: description.trim(),
      category: category.trim(), author: author.trim(), price: stroops };
  });
}

function flag(name, value) {
  demand(value === undefined || value === '' || ['0','1'].includes(value), 'BAD_CONFIG',
    `Set HANDOFF_${name} to 0 or 1.`);
  return value === '1';
}

export function commerceConfig(env = process.env) {
  const setting = name => {
    const value = handoffSetting(name, env);
    // Dashboard pastes often keep a trailing newline, which would fail every flag check.
    return typeof value === 'string' ? value.trim() : value;
  };
  const authEnabled = flag('PI_AUTH_ENABLED', setting('PI_AUTH_ENABLED'));
  const checkoutEnabled = flag('PI_CHECKOUT_ENABLED', setting('PI_CHECKOUT_ENABLED'));
  const sandbox = flag('PI_SANDBOX', setting('PI_SANDBOX') ?? '1');
  const network = setting('PI_NETWORK') || 'Pi Testnet';
  const sessionSecret = setting('SESSION_SECRET') || '';
  const url = setting('COMMERCE_URL') || (env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : env.VERCEL_URL ? `https://${env.VERCEL_URL}` : 'http://127.0.0.1:4311');
  const origin = new URL(url).origin;
  demand(!env.VERCEL || origin.startsWith('https:'),'BAD_CONFIG','Serverless accounts require an HTTPS origin.');
  demand(url.replace(/\/$/,'') === origin, 'BAD_CONFIG', 'HANDOFF_COMMERCE_URL must be an exact origin.');
  demand(['Pi Testnet','Pi Network'].includes(network), 'BAD_CONFIG', 'Set HANDOFF_PI_NETWORK to Pi Testnet or Pi Network.');
  demand(!authEnabled || sessionSecret.length >= 32, 'BAD_CONFIG', 'Set HANDOFF_SESSION_SECRET to at least 32 characters.');
  demand(!checkoutEnabled || authEnabled, 'BAD_CONFIG', 'Checkout requires Pi sign-in.');
  demand(!checkoutEnabled || sandbox === (network === 'Pi Testnet'), 'BAD_CONFIG',
    'Use Pi SDK sandbox mode on Pi Testnet and live mode on Pi Network.');
  const apiKey = setting('PI_API_KEY') || '';
  const merchant = setting('PI_MERCHANT_ADDRESS') || '';
  const priceSetting = setting('PI_PRICE');
  const price = priceSetting ? parseAmount(priceSetting) : null;
  demand(!checkoutEnabled || (apiKey && isPiAddress(merchant)),
    'BAD_CONFIG', 'Checkout requires the app API key and merchant address.');
  if (price) demand(Number(Number(formatAmount(price)).toFixed(7)) === Number(formatAmount(price)) &&
    parseAmount(Number(formatAmount(price)).toFixed(7)) === price, 'BAD_CONFIG', 'The Pi price must round-trip exactly through the SDK.');
  const origins = new Set([origin]);
  if (env.VERCEL_PROJECT_PRODUCTION_URL) origins.add(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (env.VERCEL_URL) origins.add(`https://${env.VERCEL_URL}`);
  const aiBaseUrl = String(setting('AI_BASE_URL') || '').trim();
  const aiApiKey = String(setting('AI_API_KEY') || '').trim();
  const aiModel = String(setting('AI_MODEL') || '').trim();
  const aiParts = [aiBaseUrl, aiApiKey, aiModel].filter(Boolean).length;
  demand(aiParts === 0 || aiParts === 3, 'BAD_CONFIG',
    'Set HANDOFF_AI_BASE_URL, HANDOFF_AI_API_KEY, and HANDOFF_AI_MODEL together, or leave all three empty.');
  if (aiParts === 3) {
    let aiUrl;
    try { aiUrl = new URL(providerEndpoint(aiBaseUrl)); } catch {
      throw new HandoffError('BAD_CONFIG', 'Set HANDOFF_AI_BASE_URL to a plain HTTPS inference endpoint.');
    }
    demand(aiUrl.protocol === 'https:' || ['127.0.0.1', 'localhost', '[::1]'].includes(aiUrl.hostname),
      'BAD_CONFIG', 'HANDOFF_AI_BASE_URL must use HTTPS; loopback HTTP is allowed only for local tests.');
    demand(aiApiKey.length >= 8 && aiApiKey.length <= 512 && !/[\s\x00-\x1f\x7f]/.test(aiApiKey),
      'BAD_CONFIG', 'Set HANDOFF_AI_API_KEY to the provider API key.');
    demand(aiModel.length <= 200 && !/[\x00-\x1f\x7f]/.test(aiModel),
      'BAD_CONFIG', 'Set HANDOFF_AI_MODEL to a provider model ID.');
  }
  const retentionRaw = String(setting('JOB_RETENTION_DAYS') || '30').trim();
  const jobRetentionDays = Number(retentionRaw);
  demand(/^\d+$/.test(retentionRaw) && Number.isInteger(jobRetentionDays) &&
    jobRetentionDays >= 1 && jobRetentionDays <= 365, 'BAD_CONFIG',
  'Set HANDOFF_JOB_RETENTION_DAYS to a whole number from 1 to 365.');
  return {
    authEnabled, checkoutEnabled, sessionSecret, network, origin, origins,
    sandbox, apiKey, merchant, price,
    hostedAgents: hostedAgents(setting('HOSTED_AGENTS')),
    pgTlsVerify: flag('PG_TLS_VERIFY', setting('PG_TLS_VERIFY') ?? '1'),
    aiBaseUrl, aiApiKey, aiModel, aiEnabled: aiParts === 3, jobRetentionDays,
    databaseUrl: setting('DATABASE_URL') || env.DATABASE_URL || env.POSTGRES_URL || '',
    // Managed Postgres sometimes serves a private certificate chain (for example Supabase's
    // root CA). Supplying that CA keeps full verification instead of disabling TLS checks.
    databaseCa: (setting('DATABASE_CA') || '').replace(/\\n/g,'\n').trim(),
    serverless: Boolean(env.VERCEL),
    pgliteDir: setting('COMMERCE_PGLITE_DIR') || 'data/commerce'
  };
}

export const COMMERCE_CSP = "default-src 'self'; script-src 'self' https://sdk.minepi.com; style-src 'self'; img-src 'self' data:; connect-src 'self' https://api.minepi.com https://sdk.minepi.com https://socialchain.app; frame-src https://sdk.minepi.com https://sandbox.minepi.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://*.pinet.com https://*.minepi.com";
export const COMMERCE_PERMISSIONS = 'camera=(), microphone=(), geolocation=()';
