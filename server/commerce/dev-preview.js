import { createHash, randomUUID } from 'node:crypto';
import { createAccounts } from './accounts.js';

export const DEV_PREVIEW_UID = 'handoff-local-preview';
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;

const AGENT_TITLES = {
  'follow-up-desk': 'Follow-up Desk',
  'recap-desk': 'Recap Desk',
  'support-reply-desk': 'Support Reply Desk',
  'prospect-brief-desk': 'Prospect Brief Desk',
};

export function devPreviewEnabled(env = process.env) {
  return env.HANDOFF_DEV_PREVIEW === '1' || env.RELAY_DEV_PREVIEW === '1';
}

export async function seedPreviewData(database, config, now = Date.now()) {
  const network = config.network;
  const merchant = config.merchant || 'local-preview-merchant';
  const completed = [
    {
      key: 'follow-up', agent: 'follow-up-desk', amount: '12500000',
      startsAt: now - 18 * MINUTE,
    },
    {
      key: 'recap', agent: 'recap-desk', amount: '7500000',
      startsAt: now - 3 * HOUR,
    },
    {
      key: 'support', agent: 'support-reply-desk', amount: '10000000',
      startsAt: now - DAY - 2 * HOUR,
    },
  ];
  return database.transaction(async tx => {
    const account = (await tx.query(`INSERT INTO relay_accounts(id,pi_uid,username,created_at)
      VALUES($1,$2,$3,$4)
      ON CONFLICT(pi_uid) DO UPDATE SET username=EXCLUDED.username
      RETURNING *`, [randomUUID(), DEV_PREVIEW_UID, 'Preview Pioneer', now])).rows[0];
    const accountId = account.id;

    const paymentIds = `SELECT p.id FROM relay_payments p
      JOIN relay_intents i ON i.id=p.intent_id WHERE i.account_id=$1`;
    const entitlementIds = `SELECT id FROM relay_entitlements
      WHERE account_id=$1 OR payment_id IN (${paymentIds})`;
    await tx.query(`DELETE FROM relay_jobs WHERE account_id=$1 OR credit_id IN (
      SELECT id FROM relay_job_credits WHERE account_id=$1 OR payment_id IN (${paymentIds}))`, [accountId]);
    await tx.query(`DELETE FROM relay_job_credits WHERE account_id=$1 OR payment_id IN (${paymentIds})`, [accountId]);
    await tx.query(`DELETE FROM relay_pairings WHERE account_id=$1 OR entitlement_id IN (${entitlementIds})`, [accountId]);
    await tx.query(`DELETE FROM relay_devices WHERE account_id=$1 OR entitlement_id IN (${entitlementIds})`, [accountId]);
    await tx.query(`DELETE FROM relay_deliverables WHERE account_id=$1 OR entitlement_id IN (${entitlementIds})`, [accountId]);
    await tx.query(`DELETE FROM relay_entitlements WHERE account_id=$1 OR payment_id IN (${paymentIds})`, [accountId]);
    await tx.query(`DELETE FROM relay_payments WHERE intent_id IN (
      SELECT id FROM relay_intents WHERE account_id=$1)`, [accountId]);
    await tx.query('DELETE FROM relay_intents WHERE account_id=$1', [accountId]);

    for (const entry of completed) {
      const intentId = `preview-intent-${entry.key}`;
      const paymentId = `preview-payment-${entry.key}`;
      const creditId = `preview-credit-${entry.key}`;
      const txid = createHash('sha256').update(`handoff-dev-preview:${entry.key}`).digest('hex');
      const memo = `Handoff ${AGENT_TITLES[entry.agent]} / 1 job`;
      await tx.query(`INSERT INTO relay_intents(id,account_id,agent,network,merchant,amount_stroops,
        memo,state,payment_id,created_at,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,'completed',$8,$9,$10)`, [
        intentId, accountId, entry.agent, network, merchant, entry.amount,
        memo, paymentId, entry.startsAt, entry.startsAt + DAY,
      ]);
      await tx.query(`INSERT INTO relay_payments(id,intent_id,state,network,txid,completed_at)
        VALUES($1,$2,'completed',$3,$4,$5)`, [
        paymentId, intentId, network, txid, entry.startsAt,
      ]);
      await tx.query(`INSERT INTO relay_job_credits(id,account_id,payment_id,agent,network,total,used,created_at)
        VALUES($1,$2,$3,$4,$5,1,0,$6)`, [
        creditId, accountId, paymentId, entry.agent, network, entry.startsAt,
      ]);
    }

    const pendingAgent = 'prospect-brief-desk';
    const pendingCreatedAt = now - 42 * MINUTE;
    await tx.query(`INSERT INTO relay_intents(id,account_id,agent,network,merchant,amount_stroops,
      memo,state,payment_id,created_at,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,'open',NULL,$8,$9)`, [
      'preview-intent-prospect', accountId, pendingAgent, network, merchant, '15000000',
      `Handoff ${AGENT_TITLES[pendingAgent]} / 1 job`, pendingCreatedAt, now + DAY,
    ]);

    return { accountId, hires: completed.length, credits: completed.length, pending: 1 };
  });
}

export function createDevPreview({ database, config }) {
  // The stub Pi client gives the seeded account a real local session row.
  const accounts = createAccounts(database, {
    async me() {
      return {
        uid: DEV_PREVIEW_UID,
        username: 'Preview Pioneer',
        credentials: {
          scopes: ['username', 'payments'],
          valid_until: { iso8601: new Date(Date.now() + HOUR).toISOString() },
        },
      };
    },
  }, { ...config, authEnabled: true });
  let current = null;
  let pending = null;

  return {
    prepare: () => seedPreviewData(database, config),
    // Reuse one local session so concurrent /session calls share a cookie and CSRF token.
    session: () => {
      if (current && current.expires > Date.now() + 1000) {
        return accounts.session(current.token).then(existing => {
          if (existing) return current;
          current = null;
          return issue();
        });
      }
      return issue();
    },
  };

  async function issue() {
    pending ??= accounts.signIn('handoff-dev-preview', 'handoff-dev-preview')
      .then(session => {
        current = session;
        return session;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }
}
