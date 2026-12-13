import { demand } from '../errors.js';
import { parseAmount, formatAmount } from '../../shared/invoices.js';
import { isPiAddress } from '../../shared/pi-address.js';
import { loadEntitlementKeys } from '../entitlement-token.js';
import { handoffSetting } from '../settings.js';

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
  demand(!checkoutEnabled || (authEnabled && network === 'Pi Testnet'), 'BAD_CONFIG',
    'Checkout requires sign-in and is Testnet-only.');
  demand(!checkoutEnabled || sandbox,'BAD_CONFIG','Testnet checkout requires Pi SDK sandbox mode.');
  const apiKey = setting('PI_API_KEY') || '';
  const merchant = setting('PI_MERCHANT_ADDRESS') || '';
  const priceSetting = setting('PI_PRICE');
  const price = priceSetting ? parseAmount(priceSetting) : null;
  demand(!checkoutEnabled || (apiKey && isPiAddress(merchant) && price),
    'BAD_CONFIG', 'Testnet checkout requires the app API key, merchant address, and an explicit Pi price.');
  if (price) demand(Number(Number(formatAmount(price)).toFixed(7)) === Number(formatAmount(price)) &&
    parseAmount(Number(formatAmount(price)).toFixed(7)) === price, 'BAD_CONFIG', 'The Pi price must round-trip exactly through the SDK.');
  const origins = new Set([origin]);
  if (env.VERCEL_PROJECT_PRODUCTION_URL) origins.add(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  if (env.VERCEL_URL) origins.add(`https://${env.VERCEL_URL}`);
  const activationEnabled=flag('DEVICE_ACTIVATION_ENABLED', setting('DEVICE_ACTIVATION_ENABLED'));
  demand(!activationEnabled||checkoutEnabled,'BAD_CONFIG','Device activation requires Testnet checkout.');
  const signingKeys=activationEnabled?loadEntitlementKeys({privateKey:setting('ENTITLEMENT_PRIVATE_KEY'),
    publicKey:setting('ENTITLEMENT_PUBLIC_KEY'),kid:setting('ENTITLEMENT_KID')}):null;
  return {
    authEnabled, checkoutEnabled, sessionSecret, network, origin, origins,
    sandbox, apiKey, merchant, price,
    pgTlsVerify: flag('PG_TLS_VERIFY', setting('PG_TLS_VERIFY') ?? '1'),
    activationEnabled,signingKeys,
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
