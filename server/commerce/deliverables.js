import { randomUUID } from 'node:crypto';
import { demand } from '../errors.js';
import { normalizeRevision, runWorkflowSample, PUBLIC_SAMPLE_ID } from './sample.js';

const MAX_VERSIONS = 20;

function parseQuality(value) {
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.checks)) return parsed;
  } catch { /* Fall through to a conservative empty rubric. */ }
  return { passed: 0, total: 0, checks: [] };
}

function present(row) {
  return {
    id: row.id,
    entitlement_id: row.entitlement_id,
    agent: row.agent,
    source: row.source,
    version: Number(row.version),
    request: row.request || '',
    content: row.content,
    quality: parseQuality(row.quality),
    delivery_ms: Number(row.delivery_ms),
    created_at: Number(row.created_at)
  };
}

export async function ensureInitialDeliverable(tx, { accountId, entitlementId, agent }) {
  const existing = (await tx.query(
    'SELECT id FROM relay_deliverables WHERE entitlement_id=$1 LIMIT 1', [entitlementId]
  )).rows[0];
  if (existing) return existing;
  const sample = runWorkflowSample(agent);
  await tx.query(`INSERT INTO relay_deliverables
    (id,account_id,entitlement_id,agent,source,version,request,content,quality,delivery_ms,created_at)
    VALUES($1,$2,$3,$4,$5,1,'',$6,$7,$8,$9)
    ON CONFLICT(entitlement_id,version) DO NOTHING`, [
    randomUUID(), accountId, entitlementId, agent, PUBLIC_SAMPLE_ID,
    sample.content, JSON.stringify(sample.quality), sample.delivery_ms, Date.now()
  ]);
  return (await tx.query(
    'SELECT id FROM relay_deliverables WHERE entitlement_id=$1 ORDER BY version LIMIT 1', [entitlementId]
  )).rows[0];
}

function nextVersionRow(rows) {
  const latest = rows[0];
  const version = Number(latest?.version ?? 0) + 1;
  demand(version <= MAX_VERSIONS, 'DELIVERY_VERSION_LIMIT',
    'This hire has reached its completed-work version limit.', 409);
  return version;
}

export function createDeliverables(database) {
  async function owned(tx, accountId, id) {
    const row = (await tx.query(`SELECT d.* FROM relay_deliverables d
      JOIN relay_entitlements e ON e.id=d.entitlement_id
      WHERE d.id=$1 AND d.account_id=$2 AND e.account_id=$2`, [id, accountId])).rows[0];
    demand(row, 'DELIVERABLE_NOT_FOUND', 'This completed work was not found.', 404);
    return row;
  }
  async function versions(tx, entitlementId) {
    return (await tx.query(
      'SELECT * FROM relay_deliverables WHERE entitlement_id=$1 ORDER BY version DESC', [entitlementId]
    )).rows;
  }
  async function revisionHistory(tx, entitlementId) {
    const rows = (await tx.query(
      'SELECT version, request FROM relay_deliverables WHERE entitlement_id=$1 ORDER BY version ASC', [entitlementId]
    )).rows;
    const history = [];
    for (const row of rows) {
      if (!row.request) history.length = 0;
      else history.push(`Revision request (v${row.version}): ${row.request}`);
    }
    return history;
  }
  async function insertVersion(tx, { accountId, sourceRow, version, request, sample, content = sample.content }) {
    const row = (await tx.query(`INSERT INTO relay_deliverables
      (id,account_id,entitlement_id,agent,source,version,request,content,quality,delivery_ms,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, [
      randomUUID(), accountId, sourceRow.entitlement_id, sourceRow.agent, sourceRow.source, version,
      request, content, JSON.stringify(sample.quality), sample.delivery_ms, Date.now()
    ])).rows[0];
    return present(row);
  }
  return {
    async list(accountId) {
      const entitlements = (await database.query(
        'SELECT id,agent FROM relay_entitlements WHERE account_id=$1 ORDER BY starts_at DESC, id DESC', [accountId]
      )).rows;
      for (const entitlement of entitlements) {
        await ensureInitialDeliverable(database, {
          accountId, entitlementId: entitlement.id, agent: entitlement.agent
        });
      }
      const rows = (await database.query(
        'SELECT * FROM relay_deliverables WHERE account_id=$1 ORDER BY created_at DESC, version DESC', [accountId]
      )).rows;
      return rows.map(present);
    },
    async reuse(accountId, id) {
      return database.transaction(async tx => {
        const sourceRow = await owned(tx, accountId, id);
        await tx.query('SELECT id FROM relay_entitlements WHERE id=$1 FOR UPDATE', [sourceRow.entitlement_id]);
        const version = nextVersionRow(await versions(tx, sourceRow.entitlement_id));
        const sample = runWorkflowSample(sourceRow.agent);
        return insertVersion(tx, { accountId, sourceRow, version, request: '', sample });
      });
    },
    async revise(accountId, id, instruction) {
      const request = normalizeRevision(instruction);
      return database.transaction(async tx => {
        const sourceRow = await owned(tx, accountId, id);
        await tx.query('SELECT id FROM relay_entitlements WHERE id=$1 FOR UPDATE', [sourceRow.entitlement_id]);
        const version = nextVersionRow(await versions(tx, sourceRow.entitlement_id));
        const sample = runWorkflowSample(sourceRow.agent);
        const history = await revisionHistory(tx, sourceRow.entitlement_id);
        history.push(`Revision request (v${version}): ${request}`);
        const content = `${history.join('\n')}\n\n${sample.content}`;
        return insertVersion(tx, { accountId, sourceRow, version, request, sample, content });
      });
    }
  };
}
