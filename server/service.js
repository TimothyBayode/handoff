import { DEFAULT_WORKFLOW_ID, getWorkflow, parseMeta } from './workflows.js';
import { checkGrant, loadGrant, makeGrant, permittedInput, presentGrant, requireTools,
  revokeGrant, verifyGrantInputs } from './grants.js';
import { hash, id } from './store.js';
import { HandoffError, demand } from './errors.js';

export function createService(store, model, activation = { require() {} }) {
  const active = new Map();
  const denied = (grantId, error, runId = null) => store.event('action.refused', {
    grantId, runId, detail: { code: error.code || 'INVALID_REQUEST' }
  });
  const today = () => new Date().toISOString().slice(0, 10);
  return {
    store,
    model,
    importCsv({ name, content, agent = DEFAULT_WORKFLOW_ID }) {
      const workflow = getWorkflow(agent);
      demand(typeof name === 'string' && name.trim().length > 0 && name.length <= 120 &&
        !/[\x00-\x1f\x7f]/.test(name), 'BAD_NAME', 'Use a short file name.');
      let parsed;
      try { parsed = workflow.parse(content); }
      catch (error) {
        if (error instanceof HandoffError) throw error;
        throw new HandoffError(workflow.parseErrorCode || 'BAD_CSV', error.message);
      }
      const inputId = id('in');
      const digest = hash(content);
      store.db.prepare('INSERT INTO imports(id,name,agent,content,digest,created_at) VALUES(?,?,?,?,?,?)')
        .run(inputId, name.trim(), workflow.id, content, digest, Date.now());
      store.event('import.created', { detail: { inputId, count: parsed.count, agent: workflow.id } });
      return { id: inputId, name: name.trim(), agent: workflow.id, count: parsed.count, digest };
    },
    grant: request => makeGrant(store, request),
    revoke(grantId) {
      revokeGrant(store, grantId);
      active.get(grantId)?.abort();
    },
    snapshot() {
      return {
        imports: store.db.prepare('SELECT id,name,agent,digest,created_at FROM imports ORDER BY created_at DESC,rowid DESC').all(),
        grants: store.db.prepare('SELECT * FROM grants ORDER BY created_at DESC,rowid DESC').all().map(row => presentGrant(row)),
        runs: store.db.prepare('SELECT * FROM runs ORDER BY started_at DESC,rowid DESC LIMIT 100').all()
          .map(row => ({ ...row, report: row.report ? JSON.parse(row.report) : null })),
        drafts: store.db.prepare(`SELECT drafts.*, runs.grant_id, runs.mode, grants.agent FROM drafts
          JOIN runs ON runs.id=drafts.run_id
          JOIN grants ON grants.id=runs.grant_id
          ORDER BY runs.started_at DESC,drafts.rowid ASC LIMIT 500`).all()
          .map(row => ({ ...row, meta: parseMeta(row.meta) })),
        events: store.db.prepare('SELECT * FROM events ORDER BY seq DESC LIMIT 100').all()
          .map(row => ({ ...row, detail: JSON.parse(row.detail) }))
      };
    },
    async run({ grantId, mode = 'template' }) {
      demand(['template', 'local-model'].includes(mode), 'BAD_MODE', 'Choose templates or the local model.');
      const controller = new AbortController();
      let runId, workflow;
      try {
        demand(!active.has(grantId), 'RUN_BUSY', 'This grant already has a running task.', 409);
        active.set(grantId, controller);
        if (mode === 'local-model') {
          if (activation.configured) await activation.sync();
          const current = typeof grantId === 'string'
            ? store.db.prepare('SELECT agent FROM grants WHERE id=?').get(grantId) : null;
          if (current) activation.require(current.agent);
        }
        const { grant, inputs } = store.transaction(() => {
          const loaded = loadGrant(store, grantId);
          workflow = loaded.workflow;
          requireTools(loaded.grant, workflow, [workflow.tools.read, workflow.tools.draft]);
          verifyGrantInputs(store, loaded.grant);
          demand(loaded.grant.used_runs < loaded.grant.max_runs, 'RUN_LIMIT', 'This grant has used all its runs.', 403);
          const inputs = JSON.parse(loaded.grant.inputs).map(input => permittedInput(store, grantId, input.id));
          runId = id('run');
          store.db.prepare('UPDATE grants SET used_runs=used_runs+1 WHERE id=?').run(grantId);
          store.db.prepare("INSERT INTO runs(id,grant_id,mode,state,started_at) VALUES(?,?,?,'running',?)")
            .run(runId, grantId, mode, Date.now());
          store.event('run.started', { grantId, runId, detail: { mode, agent: workflow.id } });
          return { grant: loaded.grant, inputs };
        });
        const groups = inputs.map(input => {
          try { return { input, parsed: workflow.parse(input.content) }; }
          catch (error) {
            if (error instanceof HandoffError) throw error;
            throw new HandoffError(workflow.parseErrorCode || 'BAD_IMPORT', error.message);
          }
        });
        let plan;
        try { plan = workflow.plan(groups, today()); }
        catch (error) {
          if (error instanceof HandoffError) throw error;
          throw new HandoffError('BAD_INPUT', error.message);
        }
        const { report, candidates } = plan;
        const selected = candidates.slice(0, grant.max_drafts);
        let modelTexts;
        if (mode === 'local-model' && selected.length) {
          modelTexts = await workflow.draftWithModel(model, selected, controller.signal);
          demand(Array.isArray(modelTexts) && modelTexts.length === selected.length &&
            modelTexts.every(text => typeof text === 'string'),
            'MODEL_OUTPUT_INVALID', 'The model returned an unexpected draft count.', 502);
          if (activation.configured) await activation.sync();
        } else {
          modelTexts = selected.map(candidate => workflow.templateText(candidate));
        }
        store.transaction(() => {
          checkGrant(store, grantId, workflow.tools.draft);
          if (mode === 'local-model') activation.require(workflow.id);
          for (let index = 0; index < selected.length; index++) {
            const candidate = selected[index];
            const composed = workflow.compose(candidate, modelTexts[index]);
            const body = composed.body;
            store.db.prepare(`INSERT INTO drafts(id,run_id,input_id,invoice_id,customer,source_row,body,digest,meta)
              VALUES(?,?,?,?,?,?,?,?,?)`).run(id('draft'), runId, candidate.inputId, candidate.itemId,
              candidate.itemLabel, candidate.sourceRow, body, hash(body), JSON.stringify(composed.meta ?? {}));
          }
          store.db.prepare("UPDATE runs SET state='completed',report=?,finished_at=? WHERE id=?")
            .run(JSON.stringify({ ...report, omittedDrafts: Math.max(0, candidates.length - selected.length) }),
              Date.now(), runId);
          store.event('run.completed', { grantId, runId,
            detail: { draftCount: selected.length, mode, agent: workflow.id } });
        });
        return { runId, report };
      } catch (error) {
        // Re-check after asynchronous inference so revocation wins over a model error.
        if (runId) {
          try { checkGrant(store, grantId, workflow?.tools.draft ?? 'draft_reminders'); }
          catch (permissionError) { error = permissionError; }
          store.db.prepare('UPDATE runs SET state=?,error_code=?,finished_at=? WHERE id=?')
            .run(error.status === 403 ? 'blocked' : 'failed', error.code || 'RUN_FAILED', Date.now(), runId);
        }
        denied(grantId, error, runId);
        throw error;
      } finally {
        // A rejected concurrent request must not remove the original run's controller.
        if (active.get(grantId) === controller) active.delete(grantId);
      }
    },
    review(draftId, state) {
      demand(['approved', 'dismissed', 'pending'].includes(state), 'BAD_REVIEW', 'Choose an approval or dismissal.');
      const draft = store.db.prepare('SELECT * FROM drafts WHERE id=?').get(draftId);
      demand(draft, 'DRAFT_NOT_FOUND', 'Draft was not found.', 404);
      demand(hash(draft.body) === draft.digest, 'DRAFT_CHANGED', 'This draft has changed. Run the agent again.', 409);
      store.db.prepare('UPDATE drafts SET state=?,approved_digest=? WHERE id=?')
        .run(state, state === 'approved' ? draft.digest : null, draftId);
      store.event('draft.reviewed', { detail: { draftId, state } });
    },
    exportDrafts({ grantId, draftIds }) {
      try {
        const { grant, workflow } = loadGrant(store, grantId);
        requireTools(grant, workflow, workflow.tools.export);
        verifyGrantInputs(store, grant);
        demand(Array.isArray(draftIds) && draftIds.length > 0 && draftIds.length <= 50 &&
          new Set(draftIds).size === draftIds.length, 'BAD_SELECTION', 'Choose one to fifty different approved drafts.');
        const content = draftIds.map(draftId => {
          const draft = store.db.prepare(`SELECT drafts.*,runs.grant_id,imports.name AS input_name FROM drafts
            JOIN runs ON runs.id=drafts.run_id
            JOIN imports ON imports.id=drafts.input_id WHERE drafts.id=?`).get(draftId);
          demand(draft && draft.grant_id === grantId, 'DRAFT_DENIED', 'This draft is outside the grant.', 403);
          demand(draft.state === 'approved' && draft.approved_digest === hash(draft.body),
            'APPROVAL_REQUIRED', 'Approve each unchanged draft before exporting.', 403);
          return workflow.exportBlock(draft, draft.input_name);
        }).join('\n\n--------------------\n\n');
        const exportId = id('export');
        store.db.prepare('INSERT INTO exports(id,grant_id,content,created_at) VALUES(?,?,?,?)')
          .run(exportId, grantId, content, Date.now());
        store.event('export.created', { grantId,
          detail: { exportId, draftCount: draftIds.length, agent: workflow.id } });
        return { id: exportId, url: `/api/exports/${exportId}` };
      } catch (error) { denied(grantId, error); throw error; }
    },
    download(exportId) {
      const record = store.db.prepare('SELECT * FROM exports WHERE id=?').get(exportId);
      demand(record, 'EXPORT_NOT_FOUND', 'Export was not found.', 404);
      try {
        const { grant, workflow } = loadGrant(store, record.grant_id);
        requireTools(grant, workflow, workflow.tools.export);
        verifyGrantInputs(store, grant);
        return { ...record, filename: `${workflow.exportFilename}-${record.id}.txt` };
      } catch (error) { denied(record.grant_id, error); throw error; }
    },
    stop() { for (const controller of active.values()) controller.abort(); }
  };
}
