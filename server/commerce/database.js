import pg from 'pg';
import { HandoffError } from '../errors.js';

export function tlsForUrl(value,rejectUnauthorized = true,ca = '') {
  if (/[?&]sslmode=(disable|allow)\b/.test(value)) return false;
  try {
    if (['localhost','127.0.0.1','::1'].includes(new URL(value).hostname)) return undefined;
  } catch { /* The driver will report the malformed connection string. */ }
  return {rejectUnauthorized,...(ca?{ca}:{})};
}

export function connectionStringForTls(value,tls) {
  if (!tls) return value;
  try {
    const url=new URL(value);
    url.searchParams.delete('sslmode');
    return url.toString();
  } catch { return value; }
}

export const COMMERCE_MIGRATIONS = [[`
CREATE TABLE IF NOT EXISTS relay_accounts (
  id TEXT PRIMARY KEY, pi_uid TEXT NOT NULL UNIQUE, username TEXT, created_at BIGINT NOT NULL
)`,`CREATE TABLE IF NOT EXISTS relay_sessions (
  token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES relay_accounts(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL, scopes TEXT NOT NULL, expires_at BIGINT NOT NULL
)`,`CREATE TABLE IF NOT EXISTS relay_auth_limits (
  bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at BIGINT NOT NULL
)`,`CREATE TABLE IF NOT EXISTS relay_intents (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES relay_accounts(id),
  agent TEXT NOT NULL, network TEXT NOT NULL, merchant TEXT NOT NULL,
  amount_stroops BIGINT NOT NULL CHECK(amount_stroops>0),
  state TEXT NOT NULL CHECK(state IN ('open','approved','completed','cancelled')),
  payment_id TEXT UNIQUE, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL
)`,`CREATE UNIQUE INDEX IF NOT EXISTS relay_open_intent ON relay_intents(account_id,agent,network)
  WHERE state IN ('open','approved')`,`CREATE TABLE IF NOT EXISTS relay_payments (
  id TEXT PRIMARY KEY, intent_id TEXT NOT NULL UNIQUE REFERENCES relay_intents(id),
  state TEXT NOT NULL CHECK(state IN ('pending','approved','completed','cancelled')),
  network TEXT NOT NULL, txid TEXT, completed_at BIGINT,
  UNIQUE(network,txid)
)`,`CREATE TABLE IF NOT EXISTS relay_entitlements (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES relay_accounts(id),
  payment_id TEXT NOT NULL UNIQUE REFERENCES relay_payments(id), agent TEXT NOT NULL,
  network TEXT NOT NULL, starts_at BIGINT NOT NULL, expires_at BIGINT NOT NULL
)`],[`CREATE TABLE IF NOT EXISTS relay_pairings (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES relay_accounts(id),
  entitlement_id TEXT NOT NULL REFERENCES relay_entitlements(id), code_hash TEXT NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL, used_at BIGINT, created_at BIGINT NOT NULL
)`,`CREATE TABLE IF NOT EXISTS relay_devices (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES relay_accounts(id),
  entitlement_id TEXT NOT NULL REFERENCES relay_entitlements(id), public_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, revoked_at BIGINT, created_at BIGINT NOT NULL, last_seen_at BIGINT NOT NULL
)`,`CREATE INDEX IF NOT EXISTS relay_devices_account ON relay_devices(account_id,created_at)`],[`
  ALTER TABLE relay_intents ADD COLUMN memo TEXT NOT NULL DEFAULT 'Relay Follow-up Desk / 30-day Testnet access'
`],[`
CREATE TABLE IF NOT EXISTS relay_agents (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL,
  author TEXT NOT NULL, price_stroops BIGINT NOT NULL CHECK(price_stroops>=0),
  active BOOLEAN NOT NULL DEFAULT TRUE, updated_at BIGINT NOT NULL
)`
],[
  `ALTER TABLE relay_accounts ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_sessions ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_auth_limits ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_intents ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_payments ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_entitlements ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_pairings ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_devices ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_agents ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_schema_migrations ENABLE ROW LEVEL SECURITY`
],[
  `CREATE TABLE IF NOT EXISTS relay_deliverables (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES relay_accounts(id),
  entitlement_id TEXT NOT NULL REFERENCES relay_entitlements(id) ON DELETE CASCADE,
  agent TEXT NOT NULL,
  source TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>0),
  request TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  quality TEXT NOT NULL,
  delivery_ms INTEGER NOT NULL CHECK(delivery_ms>=0),
  created_at BIGINT NOT NULL,
  UNIQUE(entitlement_id,version)
)`,
  `CREATE INDEX IF NOT EXISTS relay_deliverables_account
  ON relay_deliverables(account_id,created_at DESC)`,
  `ALTER TABLE relay_deliverables ENABLE ROW LEVEL SECURITY`
],[
  `CREATE TABLE IF NOT EXISTS relay_job_credits (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES relay_accounts(id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL UNIQUE REFERENCES relay_payments(id),
  agent TEXT NOT NULL,
  network TEXT NOT NULL,
  total INTEGER NOT NULL CHECK(total BETWEEN 1 AND 100),
  used INTEGER NOT NULL DEFAULT 0 CHECK(used>=0 AND used<=total),
  created_at BIGINT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS relay_job_credits_account
  ON relay_job_credits(account_id,agent,created_at)`,
  `CREATE TABLE IF NOT EXISTS relay_jobs (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES relay_accounts(id) ON DELETE CASCADE,
  credit_id TEXT NOT NULL REFERENCES relay_job_credits(id) ON DELETE CASCADE,
  agent TEXT NOT NULL,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('running','completed','failed')),
  idempotency_key TEXT,
  report TEXT,
  error_code TEXT,
  created_at BIGINT NOT NULL,
  started_at BIGINT NOT NULL,
  finished_at BIGINT,
  expires_at BIGINT NOT NULL
)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS relay_jobs_idempotency
  ON relay_jobs(account_id,idempotency_key) WHERE idempotency_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS relay_jobs_account
  ON relay_jobs(account_id,created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS relay_job_drafts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES relay_jobs(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES relay_accounts(id) ON DELETE CASCADE,
  input_name TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_label TEXT NOT NULL,
  source_row INTEGER NOT NULL CHECK(source_row>0),
  body TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '{}',
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','dismissed')),
  created_at BIGINT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS relay_job_drafts_job
  ON relay_job_drafts(job_id,created_at,id)`,
  `CREATE TABLE IF NOT EXISTS relay_job_exports (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES relay_jobs(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES relay_accounts(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at BIGINT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS relay_job_exports_job
  ON relay_job_exports(job_id,created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS relay_desktop_logins (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  poll_hash TEXT NOT NULL UNIQUE,
  account_id TEXT REFERENCES relay_accounts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','consumed')),
  scopes TEXT NOT NULL DEFAULT '[]',
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  approved_at BIGINT,
  consumed_at BIGINT
)`,
  `CREATE INDEX IF NOT EXISTS relay_desktop_logins_expiry
  ON relay_desktop_logins(expires_at)`,
  `ALTER TABLE relay_job_credits ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_jobs ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_job_drafts ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_job_exports ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE relay_desktop_logins ENABLE ROW LEVEL SECURITY`,
  `INSERT INTO relay_job_credits(id,account_id,payment_id,agent,network,total,used,created_at)
  SELECT 'legacy-' || e.id,e.account_id,e.payment_id,e.agent,e.network,1,0,e.starts_at
  FROM relay_entitlements e
  WHERE e.expires_at > (EXTRACT(EPOCH FROM CURRENT_TIMESTAMP) * 1000)::BIGINT
  ON CONFLICT(payment_id) DO NOTHING`
]
];

export async function applyCommerceMigrations(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS relay_schema_migrations (
    version INTEGER PRIMARY KEY, applied_at BIGINT NOT NULL
  )`);
  const rows=await client.query('SELECT version FROM relay_schema_migrations ORDER BY version');
  const applied=new Set(rows.rows.map(row=>Number(row.version)));
  const newest=Math.max(0,...applied);
  if (newest>COMMERCE_MIGRATIONS.length) throw new HandoffError('DATABASE_VERSION_NEWER',
    'The database was written by a newer Handoff release.',503);
  for (let index=0;index<COMMERCE_MIGRATIONS.length;index++) {
    const version=index+1;
    if (applied.has(version)) continue;
    for (const statement of COMMERCE_MIGRATIONS[index]) await client.query(statement);
    await client.query('INSERT INTO relay_schema_migrations(version,applied_at) VALUES($1,$2)',[version,Date.now()]);
  }
}

export async function openCommerceDatabase(config) {
  let database;
  if (config.databaseUrl) {
    const ssl=tlsForUrl(config.databaseUrl,config.pgTlsVerify !== false,config.databaseCa);
    const pool = new pg.Pool({connectionString:connectionStringForTls(config.databaseUrl,ssl), ssl,
      max:3, connectionTimeoutMillis:5000, idleTimeoutMillis:10_000, query_timeout:8000});
    database = {
      query: (sql, params) => pool.query(sql, params),
      exec: sql => pool.query(sql),
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn({query:(sql,params)=>client.query(sql,params)});
          await client.query('COMMIT');
          return result;
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
      },
      close: () => pool.end()
    };
  } else throw new HandoffError('NO_DATABASE','The hosted account service needs a persistent Postgres connection.',503);
  try {
    await database.transaction(async tx=>{
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('relay-commerce-schema-v1'))");
      await applyCommerceMigrations(tx);
    });
  }
  catch (error) { await database.close(); throw error; }
  return database;
}
