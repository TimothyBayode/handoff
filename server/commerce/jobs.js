import { randomUUID } from 'node:crypto';
import { demand, HandoffError } from '../errors.js';
import { findWorkflow } from '../workflows.js';
import { presentCredit } from './payments.js';

const MAX_DRAFTS = 5;
const MAX_CONTENT_BYTES = 256 * 1024;
const IDEMPOTENCY = /^[A-Za-z0-9_.:-]{1,128}$/;

function parseJson(value, fallback) {
  try {
    const parsed = JSON.parse(value);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function presentJob(row) {
  return {
    id: row.id,
    agent: row.agent,
    name: row.name,
    state: row.state,
    report: row.report ? parseJson(row.report, null) : null,
    error_code: row.error_code || null,
    created_at: Number(row.created_at),
    started_at: Number(row.started_at),
    finished_at: row.finished_at === null || row.finished_at === undefined ? null : Number(row.finished_at),
    expires_at: Number(row.expires_at),
  };
}

function presentDraft(row) {
  return {
    id: row.id,
    job_id: row.job_id,
    input_name: row.input_name,
    item_id: row.item_id,
    item_label: row.item_label,
    source_row: Number(row.source_row),
    body: row.body,
    meta: parseJson(row.meta, {}),
    state: row.state,
    created_at: Number(row.created_at),
  };
}

export function createJobs(database, model, config, catalogue) {
  function enabled() {
    demand(config.aiEnabled && model.configured, 'AI_DISABLED',
      'Hosted AI is not configured for this deployment.', 503);
  }
  async function cleanup(now = Date.now()) {
    await database.query('DELETE FROM relay_jobs WHERE expires_at<=$1', [now]);
  }
  async function ownedJob(accountId, jobId) {
    demand(typeof jobId === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(jobId),
      'JOB_NOT_FOUND', 'This job was not found.', 404);
    const job = (await database.query('SELECT * FROM relay_jobs WHERE id=$1 AND account_id=$2', [jobId, accountId])).rows[0];
    demand(job, 'JOB_NOT_FOUND', 'This job was not found.', 404);
    return job;
  }
  async function presentResult(accountId, jobId, replayed = false) {
    const job = await ownedJob(accountId, jobId);
    const drafts = (await database.query(
      'SELECT * FROM relay_job_drafts WHERE job_id=$1 AND account_id=$2 ORDER BY created_at ASC, id ASC',
      [jobId, accountId],
    )).rows;
    const credit = (await database.query('SELECT * FROM relay_job_credits WHERE id=$1', [job.credit_id])).rows[0];
    return {
      job: presentJob(job),
      drafts: drafts.map(presentDraft),
      credit: credit ? presentCredit(credit) : null,
      replayed,
    };
  }
  async function failJob(jobId, creditId, error) {
    try {
      await database.transaction(async tx => {
        const job = (await tx.query('SELECT * FROM relay_jobs WHERE id=$1 FOR UPDATE', [jobId])).rows[0];
        if (!job || job.state !== 'running') return;
        await tx.query('UPDATE relay_job_credits SET used=GREATEST(used-1,0) WHERE id=$1', [creditId]);
        await tx.query("UPDATE relay_jobs SET state='failed',error_code=$1,finished_at=$2 WHERE id=$3",
          [typeof error?.code === 'string' ? error.code : 'JOB_FAILED', Date.now(), jobId]);
      });
    } catch {
      // The provider failure is still reported; a retry is safe under a new idempotency key.
    }
  }
  return {
    async list(accountId) {
      await cleanup();
      const rows = (await database.query(`SELECT j.*,
        (SELECT count(*) FROM relay_job_drafts d WHERE d.job_id=j.id) AS draft_count,
        (SELECT count(*) FROM relay_job_drafts d WHERE d.job_id=j.id AND d.state='approved') AS approved_count
        FROM relay_jobs j WHERE j.account_id=$1 ORDER BY j.created_at DESC LIMIT 100`,
      [accountId])).rows;
      return rows.map(row => ({
        ...presentJob(row),
        draft_count: Number(row.draft_count),
        approved_count: Number(row.approved_count),
      }));
    },
    async get(accountId, jobId) {
      await cleanup();
      const job = await ownedJob(accountId, jobId);
      const drafts = (await database.query(
        'SELECT * FROM relay_job_drafts WHERE job_id=$1 AND account_id=$2 ORDER BY created_at ASC, id ASC',
        [job.id, accountId],
      )).rows;
      return { job: presentJob(job), drafts: drafts.map(presentDraft) };
    },
    async run(session, body = {}) {
      enabled();
      const { agent, name, content } = body;
      demand(typeof agent === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(agent),
        'BAD_AGENT', 'Choose a valid agent.', 400);
      const workflow = findWorkflow(agent);
      demand(workflow, 'AGENT_NOT_FOUND', 'This agent is not available.', 404);
      const catalogueAgent = await catalogue.get(agent);
      demand(catalogueAgent, 'AGENT_NOT_FOUND', 'This agent is not available.', 404);
      demand(typeof name === 'string' && name.trim().length > 0 && name.length <= 120 &&
        !/[\x00-\x1f\x7f]/.test(name), 'BAD_NAME', 'Use a short file name.', 400);
      demand(typeof content === 'string' && content.length > 0 && Buffer.byteLength(content, 'utf8') <= MAX_CONTENT_BYTES,
        'TOO_LARGE', 'Choose a file up to 256 KB.', 413);
      let key = null;
      if (body.idempotencyKey !== undefined && body.idempotencyKey !== null && body.idempotencyKey !== '') {
        demand(typeof body.idempotencyKey === 'string' && IDEMPOTENCY.test(body.idempotencyKey),
          'BAD_IDEMPOTENCY', 'Use a valid idempotency key.', 400);
        key = body.idempotencyKey;
        const existing = (await database.query(
          'SELECT id FROM relay_jobs WHERE account_id=$1 AND idempotency_key=$2',
          [session.account.id, key],
        )).rows[0];
        if (existing) return presentResult(session.account.id, existing.id, true);
      }
      let parsed;
      try { parsed = workflow.parse(content); }
      catch (error) {
        if (error instanceof HandoffError) throw error;
        throw new HandoffError(workflow.parseErrorCode || 'BAD_INPUT', error.message, 400);
      }
      const today = new Date().toISOString().slice(0, 10);
      let plan;
      try { plan = workflow.plan([{ input: { id: 'job', name: name.trim() }, parsed }], today); }
      catch (error) {
        if (error instanceof HandoffError) throw error;
        throw new HandoffError('BAD_INPUT', error.message, 400);
      }
      const selected = plan.candidates.slice(0, MAX_DRAFTS);
      demand(selected.length > 0, 'NO_DRAFTS',
        'No items qualify for a draft in this input. No job credit was used.', 422);
      await cleanup();
      const now = Date.now();
      const jobId = randomUUID();
      const expiresAt = now + config.jobRetentionDays * 86_400_000;
      let reservation;
      try {
        reservation = await database.transaction(async tx => {
          const credit = (await tx.query(`SELECT * FROM relay_job_credits
            WHERE account_id=$1 AND agent=$2 AND network=$3 AND used<total
            ORDER BY created_at ASC, id ASC LIMIT 1 FOR UPDATE`,
          [session.account.id, agent, config.network])).rows[0];
          demand(credit, 'NO_JOB_CREDIT', 'Buy a job for this bot before running it.', 402);
          await tx.query('UPDATE relay_job_credits SET used=used+1 WHERE id=$1', [credit.id]);
          const job = (await tx.query(`INSERT INTO relay_jobs(id,account_id,credit_id,agent,name,content,state,
            idempotency_key,created_at,started_at,expires_at)
            VALUES($1,$2,$3,$4,$5,$6,'running',$7,$8,$8,$9) RETURNING *`,
          [jobId, session.account.id, credit.id, agent, name.trim(), content, key, now, expiresAt])).rows[0];
          return { job, credit };
        });
      } catch (error) {
        if (key && error?.code === '23505') {
          const existing = (await database.query(
            'SELECT id FROM relay_jobs WHERE account_id=$1 AND idempotency_key=$2',
            [session.account.id, key],
          )).rows[0];
          if (existing) return presentResult(session.account.id, existing.id, true);
        }
        throw error;
      }
      const modelTexts = await (async () => {
        try {
          const texts = await workflow.draftWithModel(model, selected);
          demand(Array.isArray(texts) && texts.length === selected.length &&
            texts.every(text => typeof text === 'string'),
          'MODEL_OUTPUT_INVALID', 'The model returned an unexpected draft count.', 502);
          return texts;
        } catch (error) {
          await failJob(jobId, reservation.credit.id, error);
          throw error instanceof HandoffError
            ? error
            : new HandoffError('AI_FAILED', 'Hosted AI drafting failed. No credit was used.', 503);
        }
      })();
      const drafts = selected.map((candidate, index) => {
        const composed = workflow.compose(candidate, modelTexts[index]);
        return {
          id: randomUUID(),
          input_name: name.trim(),
          itemId: candidate.itemId,
          itemLabel: candidate.itemLabel,
          sourceRow: candidate.sourceRow,
          body: composed.body,
          meta: JSON.stringify(composed.meta ?? candidate.meta ?? {}),
        };
      });
      const report = { ...plan.report, omittedDrafts: Math.max(0, plan.candidates.length - selected.length) };
      await database.transaction(async tx => {
        const job = (await tx.query('SELECT * FROM relay_jobs WHERE id=$1 FOR UPDATE', [jobId])).rows[0];
        demand(job && job.state === 'running', 'JOB_CHANGED', 'This job changed while it was running.', 409);
        const completedAt = Date.now();
        for (const [index, draft] of drafts.entries()) {
          await tx.query(`INSERT INTO relay_job_drafts(id,job_id,account_id,input_name,item_id,item_label,
            source_row,body,meta,state,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10)`,
          [draft.id, jobId, session.account.id, draft.input_name, draft.itemId, draft.itemLabel,
            draft.sourceRow, draft.body, draft.meta, completedAt + index]);
        }
        await tx.query("UPDATE relay_jobs SET state='completed',report=$1,finished_at=$2 WHERE id=$3",
          [JSON.stringify(report), completedAt, jobId]);
      });
      return presentResult(session.account.id, jobId);
    },
    async review(accountId, jobId, draftId, state) {
      demand(['pending', 'approved', 'dismissed'].includes(state),
        'BAD_REVIEW', 'Choose an approval or dismissal.', 400);
      const job = await ownedJob(accountId, jobId);
      demand(typeof draftId === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(draftId),
        'DRAFT_NOT_FOUND', 'This draft was not found.', 404);
      const result = await database.query(`UPDATE relay_job_drafts SET state=$1
        WHERE id=$2 AND job_id=$3 AND account_id=$4 RETURNING *`,
      [state, draftId, job.id, accountId]);
      demand(result.rows.length === 1, 'DRAFT_NOT_FOUND', 'This draft was not found.', 404);
      return presentDraft(result.rows[0]);
    },
    async export(accountId, jobId, draftIds) {
      const job = await ownedJob(accountId, jobId);
      const workflow = findWorkflow(job.agent);
      demand(workflow, 'AGENT_NOT_FOUND', 'This agent is not available.', 404);
      demand(Array.isArray(draftIds) && draftIds.length > 0 && draftIds.length <= 50 &&
        new Set(draftIds).size === draftIds.length &&
        draftIds.every(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(id)),
      'BAD_SELECTION', 'Choose one to fifty different approved drafts.', 400);
      const rows = (await database.query(
        'SELECT * FROM relay_job_drafts WHERE job_id=$1 AND account_id=$2', [job.id, accountId],
      )).rows;
      const byId = new Map(rows.map(row => [row.id, row]));
      const selected = draftIds.map(id => {
        const draft = byId.get(id);
        demand(draft, 'DRAFT_DENIED', 'This draft is outside this job.', 403);
        demand(draft.state === 'approved', 'APPROVAL_REQUIRED',
          'Approve each draft before exporting it.', 403);
        return draft;
      });
      const content = selected.map(draft => workflow.exportBlock({
        invoice_id: draft.item_id, customer: draft.item_label,
        source_row: draft.source_row, body: draft.body,
        meta: draft.meta, input_name: draft.input_name,
      }, draft.input_name)).join('\n\n--------------------\n\n');
      const exportId = randomUUID();
      await database.query('INSERT INTO relay_job_exports(id,job_id,account_id,content,created_at) VALUES($1,$2,$3,$4,$5)',
        [exportId, job.id, accountId, content, Date.now()]);
      return {
        id: exportId,
        url: `/api/commerce/jobs/${job.id}/exports/${exportId}`,
        filename: `${workflow.exportFilename}-${exportId}.txt`,
      };
    },
    async downloadExport(accountId, jobId, exportId) {
      demand(typeof exportId === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(exportId),
        'EXPORT_NOT_FOUND', 'This export was not found.', 404);
      const row = (await database.query(`SELECT x.id,x.content,x.created_at,j.agent,j.id AS job_id
        FROM relay_job_exports x JOIN relay_jobs j ON j.id=x.job_id
        WHERE x.id=$1 AND x.job_id=$2 AND x.account_id=$3`,
      [exportId, jobId, accountId])).rows[0];
      demand(row, 'EXPORT_NOT_FOUND', 'This export was not found.', 404);
      const workflow = findWorkflow(row.agent);
      demand(workflow, 'AGENT_NOT_FOUND', 'This agent is not available.', 404);
      return { id: row.id, filename: `${workflow.exportFilename}-${row.id}.txt`, content: row.content };
    },
  };
}
