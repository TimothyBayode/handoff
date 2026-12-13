import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { commerceConfig } from '../server/commerce/config.js';
import { connectionStringForTls, tlsForUrl } from '../server/commerce/database.js';

export function piAuthPreflight(env = process.env) {
  let config;
  try {
    config = commerceConfig({ ...env, VERCEL: '1' });
  } catch {
    throw new Error('Check the hosted HTTPS origin, Pi flags, and session secret in docs/PI_AUTH_SETUP.md.');
  }
  if (!config.authEnabled) throw new Error('Set HANDOFF_PI_AUTH_ENABLED=1 in the settings being checked.');
  if (config.checkoutEnabled || config.activationEnabled) throw new Error('This sign-in check requires checkout and activation to be off.');
  if (config.sandbox !== (config.network === 'Pi Testnet')) throw new Error('Use sandbox mode for Pi Testnet and turn it off for Pi Network.');
  if (!config.databaseUrl) throw new Error('Set a persistent Postgres connection URL.');

  let url;
  try { url = new URL(config.databaseUrl); } catch { /* Report a redacted error below. */ }
  if (!url?.hostname || !['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('Use a valid Postgres connection URL.');
  }
  const ssl = tlsForUrl(config.databaseUrl, config.pgTlsVerify, config.databaseCa);
  if (ssl?.rejectUnauthorized !== true || ['ssl', 'sslcert', 'sslkey', 'sslrootcert'].some(key => url.searchParams.has(key))) {
    throw new Error('Hosted Postgres must use verified TLS without connection URL overrides.');
  }
  return { origin: config.origin, network: config.network, postgres: {
    connectionString: connectionStringForTls(config.databaseUrl, ssl), ssl,
    connectionTimeoutMillis: 5000, query_timeout: 5000
  } };
}

async function check() {
  let setup;
  try { setup = piAuthPreflight(); }
  catch (error) { console.error(error.message); process.exitCode = 1; return; }

  let client;
  try {
    client = new pg.Client(setup.postgres);
    await client.connect();
    const { rows } = await client.query(`SELECT
      has_schema_privilege(current_user, current_schema(), 'USAGE') AND
      has_schema_privilege(current_user, current_schema(), 'CREATE') AS can_initialize`);
    if (rows[0]?.can_initialize !== true) {
      console.error('Postgres is reachable, but the role needs USAGE and CREATE in its current schema.');
      process.exitCode = 1;
      return;
    }
  } catch {
    console.error('Could not check Postgres. Check connectivity, credentials, and TLS trust.');
    process.exitCode = 1;
    return;
  } finally {
    await client?.end().catch(() => {
      console.error('Could not close the Postgres connection.');
      process.exitCode = 1;
    });
  }
  if (!process.exitCode) console.log(`Sign-in settings for ${setup.origin} (${setup.network}) and verified Postgres passed. No Pi sign-in was attempted.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await check();
