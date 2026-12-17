import { demand } from './errors.js';
import { hash, id } from './store.js';
import { findWorkflow } from './workflows.js';

export function presentGrant(grant, now = Date.now()) {
  return {
    ...grant, inputs: JSON.parse(grant.inputs), tools: JSON.parse(grant.tools),
    state: grant.revoked_at !== null ? 'revoked' : grant.expires_at <= now ? 'expired' : 'active'
  };
}

export function makeGrant(store, request, now = Date.now()) {
  const { inputIds, tools, days = 7, maxRuns = 10, maxDrafts = 3 } = request;
  demand(Array.isArray(inputIds) && inputIds.length > 0 && inputIds.length <= 3 &&
    new Set(inputIds).size === inputIds.length, 'BAD_INPUTS', 'Choose one to three different imports.');
  const inputs = inputIds.map(inputId => {
    demand(typeof inputId === 'string', 'BAD_INPUTS', 'Choose a valid import.');
    const input = store.db.prepare('SELECT id,name,digest,agent FROM imports WHERE id=?').get(inputId);
    demand(input, 'IMPORT_NOT_FOUND', 'An import was not found.', 404);
    return input;
  });
  const agent = inputs[0].agent;
  demand(inputs.every(input => input.agent === agent), 'BAD_INPUTS', 'Choose imports for the same agent.');
  const workflow = findWorkflow(agent);
  demand(workflow, 'BAD_AGENT', 'Choose imports from a supported agent.');
  demand(Array.isArray(tools) && new Set(tools).size === tools.length &&
    tools.includes(workflow.tools.read) && tools.every(tool => workflow.tools.all.includes(tool)),
    'BAD_TOOLS', 'Choose only the tools this agent supports.');
  demand(Number.isInteger(days) && days >= 1 && days <= 7,
    'BAD_EXPIRY', 'A grant must expire within one to seven days.');
  demand(Number.isInteger(maxRuns) && maxRuns >= 1 && maxRuns <= 50,
    'BAD_LIMIT', 'Allow between one and fifty runs.');
  demand(Number.isInteger(maxDrafts) && maxDrafts >= 1 && maxDrafts <= 5,
    'BAD_LIMIT', 'Allow between one and five drafts per run.');
  const grantId = id('gr');
  store.db.prepare(`INSERT INTO grants(id,agent,version,inputs,tools,expires_at,max_runs,max_drafts,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(grantId, workflow.id, workflow.version, JSON.stringify(inputs),
    JSON.stringify(tools), now + days * 86_400_000, maxRuns, maxDrafts, now);
  store.event('grant.created', { grantId, detail: { inputCount: inputs.length, tools, agent: workflow.id } });
  return presentGrant(store.db.prepare('SELECT * FROM grants WHERE id=?').get(grantId), now);
}

export function loadGrant(store, grantId, now = Date.now()) {
  demand(typeof grantId === 'string', 'GRANT_REQUIRED', 'Choose a permission grant.');
  const grant = store.db.prepare('SELECT * FROM grants WHERE id=?').get(grantId);
  demand(grant, 'GRANT_NOT_FOUND', 'Permission was not found.', 404);
  demand(grant.revoked_at === null, 'GRANT_REVOKED', 'This permission has been revoked.', 403);
  demand(grant.expires_at > now, 'GRANT_EXPIRED', 'This permission has expired.', 403);
  const workflow = findWorkflow(grant.agent);
  demand(workflow && grant.version === workflow.version,
    'AGENT_CHANGED', 'This agent version needs a new grant.', 403);
  return { grant, workflow };
}

export function requireTools(grant, workflow, tools) {
  const allowed = JSON.parse(grant.tools);
  const list = Array.isArray(tools) ? tools : [tools];
  demand(list.length > 0 && list.every(tool =>
    workflow.tools.all.includes(tool) && allowed.includes(tool)),
    'TOOL_DENIED', 'This tool is outside the grant.', 403);
}

export function verifyGrantInputs(store, grant) {
  for (const snapshot of JSON.parse(grant.inputs)) {
    const input = store.db.prepare('SELECT content,digest FROM imports WHERE id=?').get(snapshot.id);
    demand(input && input.digest === snapshot.digest && hash(input.content) === snapshot.digest,
      'INPUT_CHANGED', 'An input has changed. Create a new grant before continuing.', 403);
  }
}

export function checkGrant(store, grantId, tool, now = Date.now()) {
  const { grant, workflow } = loadGrant(store, grantId, now);
  requireTools(grant, workflow, tool);
  verifyGrantInputs(store, grant);
  return grant;
}

export function permittedInput(store, grantId, inputId) {
  const { grant, workflow } = loadGrant(store, grantId);
  requireTools(grant, workflow, workflow.tools.read);
  verifyGrantInputs(store, grant);
  demand(JSON.parse(grant.inputs).some(input => input.id === inputId),
    'INPUT_DENIED', 'This import is outside the grant.', 403);
  return store.db.prepare('SELECT * FROM imports WHERE id=?').get(inputId);
}

export function revokeGrant(store, grantId, now = Date.now()) {
  const grant = store.db.prepare('SELECT id FROM grants WHERE id=?').get(grantId);
  demand(grant, 'GRANT_NOT_FOUND', 'Permission was not found.', 404);
  store.db.prepare('UPDATE grants SET revoked_at=COALESCE(revoked_at,?) WHERE id=?').run(now, grantId);
  store.event('grant.revoked', { grantId });
}
