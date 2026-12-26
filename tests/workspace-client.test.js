import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bootstrapWorkspace,
  createGrant,
  createImport,
  exportWorkspaceDrafts,
  fetchWorkspace,
  reviewWorkspaceDraft,
  revokeWorkspaceGrant,
  runWorkspaceAgent,
  WORKSPACE_AGENTS,
  WorkspaceApiError,
} from '../frontend/src/workspace/api.ts';

function mockFetch(t, handler) {
  const requests = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url);
    const request = {
      path,
      method: options.method ?? 'GET',
      headers: options.headers ?? {},
      body: options.body,
      credentials: options.credentials,
    };
    requests.push(request);
    return handler(path, request);
  };
  t.after(() => { globalThis.fetch = previous; });
  return requests;
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
});

test('the local workspace client bootstraps a session and sends scoped local actions', async t => {
  let reviewed = null;
  let exportedIds = null;
  const requests = mockFetch(t, (path, request) => {
    if (path === '/api/bootstrap') return json(200, {
      csrf: 'local-csrf-1', mode: 'local', model: { configured: false, name: null },
      imports: [], grants: [], runs: [], drafts: [], events: [],
      activation: { configured: false, active: false },
    });
    if (path === '/api/workspace') return json(200, {
      imports: [], grants: [], runs: [], drafts: [], events: [],
      activation: { configured: false, active: false },
    });
    if (path === '/api/imports') return json(201, {
      id: 'in_1', name: 'invoices.csv', agent: 'follow-up-desk', count: 2, digest: 'hash-1',
    });
    if (path === '/api/grants') return json(201, {
      id: 'gr_1', agent: 'follow-up-desk', version: '1',
      inputs: [{ id: 'in_1', name: 'invoices.csv', digest: 'hash-1' }],
      tools: ['read_invoices', 'draft_reminders', 'export_drafts'],
      expires_at: 1_800_000_000_000, revoked_at: null,
      max_runs: 10, max_drafts: 3, used_runs: 0, created_at: 1_700_000_000_000, state: 'active',
    });
    if (path === '/api/runs') return json(201, { runId: 'run_1', report: { omittedDrafts: 0 } });
    if (path.startsWith('/api/drafts/')) {
      reviewed = JSON.parse(request.body);
      return json(200, { ok: true });
    }
    if (path === '/api/exports') {
      exportedIds = JSON.parse(request.body);
      return json(201, { id: 'export_1', url: '/api/exports/export_1' });
    }
    if (path.endsWith('/revoke')) return json(200, { ok: true });
    return json(404, { code: 'NOT_FOUND', error: 'missing' });
  });

  assert.deepEqual(WORKSPACE_AGENTS.map(agent => agent.id), [
    'follow-up-desk', 'recap-desk', 'support-reply-desk', 'prospect-brief-desk',
  ]);
  const boot = await bootstrapWorkspace();
  assert.equal(boot.csrf, 'local-csrf-1');
  const state = await fetchWorkspace();
  assert.equal(state.activation.configured, false);
  const created = await createImport('follow-up-desk', 'invoices.csv', 'invoice_id,customer');
  assert.equal(created.id, 'in_1');
  const grant = await createGrant({
    inputIds: ['in_1'], tools: ['read_invoices', 'draft_reminders', 'export_drafts'],
    days: 7, maxRuns: 10, maxDrafts: 3,
  });
  assert.equal(grant.id, 'gr_1');
  const run = await runWorkspaceAgent('gr_1', 'template');
  assert.equal(run.runId, 'run_1');
  await reviewWorkspaceDraft('draft_1', 'approved');
  assert.deepEqual(reviewed, { state: 'approved' });
  const exported = await exportWorkspaceDrafts('gr_1', ['draft_1']);
  assert.deepEqual(exported, { id: 'export_1', url: '/api/exports/export_1' });
  assert.deepEqual(exportedIds, { grantId: 'gr_1', draftIds: ['draft_1'] });
  await revokeWorkspaceGrant('gr_1');

  const mutations = requests.filter(request => request.method !== 'GET');
  assert.ok(mutations.length >= 6);
  for (const request of mutations) {
    assert.equal(request.headers['X-Handoff-CSRF'], 'local-csrf-1');
    assert.equal(request.headers['Content-Type'], 'application/json');
    assert.equal(request.credentials, 'same-origin');
  }
  assert.equal(JSON.parse(requests.find(request => request.path === '/api/imports').body).agent, 'follow-up-desk');
  assert.deepEqual(JSON.parse(requests.find(request => request.path === '/api/runs').body), {
    grantId: 'gr_1', mode: 'template',
  });
});

test('the local workspace client surfaces server error codes without hiding them', async t => {
  mockFetch(t, path => path === '/api/bootstrap'
    ? json(200, {
      csrf: 'local-csrf-2', mode: 'local', model: { configured: true, name: 'local-model' },
      imports: [], grants: [], runs: [], drafts: [], events: [],
      activation: { configured: true, active: false },
    })
    : json(403, { code: 'ACTIVATION_REQUIRED', error: 'Activate this device before using local AI.' }));
  await bootstrapWorkspace();
  await assert.rejects(
    runWorkspaceAgent('gr_1', 'local-model'),
    error => error instanceof WorkspaceApiError &&
      error.code === 'ACTIVATION_REQUIRED' &&
      /Activate this device/.test(error.message),
  );
});
