import { randomBytes, randomUUID, createHmac } from 'node:crypto';
import { demand } from '../errors.js';

const WINDOW = 600_000;
const LOGIN_TTL = 300_000;
const SESSION_TTL = 3_600_000;

function codeHash(secret, purpose, value) {
  return createHmac('sha256', secret).update(`relay-desktop-${purpose}-v1:${value}`).digest('hex');
}

export function createDesktopLogins(database, config, accounts) {
  const available = () => demand(config.authEnabled, 'AUTH_DISABLED', 'Pi sign-in is not configured.', 503);
  async function limit(purpose, ip, max) {
    const now = Date.now();
    const bucket = createHmac('sha256', config.sessionSecret)
      .update(`${purpose}:${Math.floor(now / WINDOW)}:${ip}`).digest('hex');
    const limited = await database.query(`INSERT INTO relay_auth_limits(bucket,count,expires_at) VALUES($1,1,$2)
      ON CONFLICT(bucket) DO UPDATE SET count=relay_auth_limits.count+1 RETURNING count`, [bucket, now + WINDOW]);
    demand(limited.rows[0].count <= max, 'RATE_LIMITED', 'Too many sign-in attempts. Try again in ten minutes.', 429);
    await database.query('DELETE FROM relay_auth_limits WHERE expires_at<$1', [now]);
  }
  async function cleanup(now = Date.now()) {
    await database.query('DELETE FROM relay_desktop_logins WHERE expires_at<=$1 OR (status=\'consumed\' AND consumed_at<$2)',
      [now, now - 3_600_000]);
  }
  return {
    async start(ip = 'unknown') {
      available();
      await limit('desktop-start', ip, 30);
      const now = Date.now();
      await cleanup(now);
      const code = randomBytes(18).toString('hex');
      const pollToken = randomBytes(32).toString('hex');
      const expiresAt = now + LOGIN_TTL;
      await database.query(`INSERT INTO relay_desktop_logins(id,code_hash,poll_hash,status,created_at,expires_at)
        VALUES($1,$2,$3,'pending',$4,$5)`, [
        randomUUID(), codeHash(config.sessionSecret, 'code', code),
        codeHash(config.sessionSecret, 'poll', pollToken), now, expiresAt,
      ]);
      return { code, pollToken, expiresAt };
    },
    async approve(session, code, ip = 'unknown') {
      available();
      await limit('desktop-approve', ip, 30);
      demand(typeof code === 'string' && /^[a-f0-9]{36}$/.test(code),
        'DESKTOP_LOGIN_INVALID', 'This PC sign-in link is invalid or expired.', 404);
      const now = Date.now();
      return database.transaction(async tx => {
        const login = (await tx.query('SELECT * FROM relay_desktop_logins WHERE code_hash=$1 FOR UPDATE',
          [codeHash(config.sessionSecret, 'code', code)])).rows[0];
        demand(login && login.status === 'pending' && Number(login.expires_at) > now,
          'DESKTOP_LOGIN_INVALID', 'This PC sign-in link is invalid or expired.', 404);
        await tx.query(`UPDATE relay_desktop_logins SET status='approved',account_id=$1,scopes=$2,approved_at=$3
          WHERE id=$4`, [session.account.id, JSON.stringify(session.scopes ?? []), now, login.id]);
        return { ok: true };
      });
    },
    async status(pollToken, ip = 'unknown') {
      available();
      await limit('desktop-status', ip, 300);
      demand(typeof pollToken === 'string' && /^[a-f0-9]{64}$/.test(pollToken),
        'DESKTOP_LOGIN_NOT_FOUND', 'This PC sign-in request was not found.', 404);
      const now = Date.now();
      return database.transaction(async tx => {
        const login = (await tx.query('SELECT * FROM relay_desktop_logins WHERE poll_hash=$1 FOR UPDATE',
          [codeHash(config.sessionSecret, 'poll', pollToken)])).rows[0];
        demand(login, 'DESKTOP_LOGIN_NOT_FOUND', 'This PC sign-in request was not found.', 404);
        if (login.status === 'pending') {
          return Number(login.expires_at) <= now ? { state: 'expired' } : { state: 'pending' };
        }
        if (login.status === 'consumed' || Number(login.expires_at) <= now) return { state: 'expired' };
        const account = (await tx.query('SELECT * FROM relay_accounts WHERE id=$1', [login.account_id])).rows[0];
        demand(account, 'DESKTOP_LOGIN_EXPIRED', 'This PC sign-in request has expired.', 404);
        let scopes = [];
        try {
          const parsed = JSON.parse(login.scopes || '[]');
          if (Array.isArray(parsed)) scopes = parsed.filter(scope => typeof scope === 'string');
        } catch { /* Use no scopes. */ }
        const issued = await accounts.createSession(tx, account.id, scopes, now + SESSION_TTL);
        await tx.query(`UPDATE relay_desktop_logins SET status='consumed',consumed_at=$1 WHERE id=$2`, [now, login.id]);
        return {
          state: 'approved',
          account: { id: account.id, username: account.username || null },
          ...issued,
        };
      });
    },
  };
}
