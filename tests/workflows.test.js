import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { createService } from '../server/service.js';
import { createModel } from '../server/model.js';
import { HandoffError } from '../server/errors.js';
import { recapExample } from '../shared/recap.js';
import { supportExample } from '../shared/tickets.js';
import { prospectExample } from '../shared/prospects.js';

const code = expected => error => error.code === expected;

function workspace(t, model = createModel(), activation) {
  const store = openStore();
  t.after(() => store.close());
  return { store, service: createService(store, model, activation) };
}

async function provider(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}/v1`;
}

test('recap desk turns notes into sourced decisions and next steps for review', async t => {
  const { service } = workspace(t);
  const input = service.importCsv({ name: 'Meeting notes.md', content: recapExample, agent: 'recap-desk' });
  assert.equal(input.agent, 'recap-desk');
  assert.equal(input.count, 3);
  const grant = service.grant({ inputIds: [input.id], tools: ['read_notes', 'draft_recap', 'export_recap'] });
  assert.equal(grant.agent, 'recap-desk');
  const { report } = await service.run({ grantId: grant.id });
  assert.equal(report.total, 3);
  assert.equal(report.decisions, 1);
  assert.equal(report.actions, 1);
  assert.equal(report.openQuestions, 1);
  const snapshot = service.snapshot();
  assert.equal(snapshot.runs[0].state, 'completed');
  assert.equal(snapshot.runs[0].report.omittedDrafts, 0);
  assert.equal(snapshot.drafts.length, 3);
  const [decision, action, question] = snapshot.drafts;
  assert.equal(decision.invoice_id, 'L5');
  assert.equal(decision.source_row, 5);
  assert.equal(decision.body, 'Decision: Launch the new pricing page next Thursday');
  assert.equal(decision.meta.kind, 'decision');
  assert.match(action.body, /^Action: Draft the migration note for existing customers \(owner: Ada\) \(due: 2026-12-20\)$/);
  assert.equal(action.meta.owner, 'Ada');
  assert.equal(question.body, 'Open question: Which marketplace listings need new screenshots?');

  assert.throws(() => service.exportDrafts({ grantId: grant.id, draftIds: [decision.id] }), code('APPROVAL_REQUIRED'));
  for (const draft of snapshot.drafts) service.review(draft.id, 'approved');
  const exported = service.exportDrafts({ grantId: grant.id, draftIds: snapshot.drafts.map(draft => draft.id) });
  const download = service.download(exported.id);
  assert.equal(download.filename, `handoff-recap-${exported.id}.txt`);
  assert.match(download.content, /Decision: Launch the new pricing page next Thursday\nSource: Meeting notes\.md line 5/);
  assert.match(download.content, /Source: Meeting notes\.md line 6/);
  assert.match(download.content, /Source: Meeting notes\.md line 7/);
});

test('support reply desk ranks open tickets and exports only approved replies', async t => {
  const { service } = workspace(t);
  const input = service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'support-reply-desk' });
  assert.equal(input.agent, 'support-reply-desk');
  assert.equal(input.count, 3);
  const grant = service.grant({ inputIds: [input.id], tools: ['read_tickets', 'draft_replies', 'export_replies'] });
  const { report } = await service.run({ grantId: grant.id, mode: 'template' });
  assert.equal(report.total, 3);
  assert.equal(report.awaitingReply, 2);
  assert.equal(report.closed, 1);
  assert.equal(report.waiting, 0);
  const { drafts } = service.snapshot();
  assert.deepEqual(drafts.map(draft => draft.invoice_id), ['T-101', 'T-102']);
  const urgent = drafts[0];
  assert.equal(urgent.customer, 'Amara');
  assert.equal(urgent.meta.ticketId, 'T-101');
  assert.equal(urgent.meta.priority, 'high');
  assert.match(urgent.body, /^Hello Amara,\n\nThank you for reaching out about ticket T-101\./);
  assert.match(urgent.body, /charged twice and cannot access my download/);
  assert.match(urgent.body, /Could you share any additional details/);
  assert.doesNotMatch(urgent.body, /T-103|Blue Room/);

  service.review(urgent.id, 'approved');
  const exported = service.exportDrafts({ grantId: grant.id, draftIds: [urgent.id] });
  const download = service.download(exported.id);
  assert.equal(download.filename, `handoff-support-replies-${exported.id}.txt`);
  assert.match(download.content, /Ticket T-101 — high priority\nCustomer: Amara\nSource: Tickets\.csv row 2/);
  assert.match(download.content, /Hello Amara/);
  assert.doesNotMatch(download.content, /T-102|Studio North/);
});

test('prospect brief desk keeps facts and open questions source-linked', async t => {
  const { service } = workspace(t);
  const input = service.importCsv({ name: 'Prospects.csv', content: prospectExample, agent: 'prospect-brief-desk' });
  assert.equal(input.agent, 'prospect-brief-desk');
  assert.equal(input.count, 2);
  const grant = service.grant({ inputIds: [input.id], tools: ['read_prospects', 'draft_briefs', 'export_briefs'] });
  const { report } = await service.run({ grantId: grant.id, mode: 'template' });
  assert.equal(report.total, 2);
  assert.equal(report.withQuestions, 1);
  assert.equal(report.withExplicitAngle, 1);
  const { drafts } = service.snapshot();
  assert.deepEqual(drafts.map(draft => draft.invoice_id), ['P-101', 'P-102']);
  const [studio, blueRoom] = drafts;
  assert.equal(studio.customer, 'Studio North');
  assert.equal(studio.source_row, 2);
  assert.match(studio.body, /^Prospect: Studio North \(Ada\)/);
  assert.match(studio.body, /- Asked for a walkthrough of the local workspace/);
  assert.match(studio.body, /Open questions:\n- when do they need to decide\?/);
  assert.match(studio.body, /Outreach angle: Reference "Asked for a walkthrough of the local workspace" and ask: when do they need to decide\?/);
  assert.equal(blueRoom.source_row, 3);
  assert.match(blueRoom.body, /Open questions:\n- None noted\./);
  assert.match(blueRoom.body, /Outreach angle: share the pricing page/);

  service.review(blueRoom.id, 'approved');
  const exported = service.exportDrafts({ grantId: grant.id, draftIds: [blueRoom.id] });
  const download = service.download(exported.id);
  assert.equal(download.filename, `handoff-prospect-briefs-${exported.id}.txt`);
  assert.match(download.content, /Prospect: Blue Room \(Sam\)/);
  assert.match(download.content, /Outreach angle: share the pricing page\nSource: Prospects\.csv row 3/);
  assert.doesNotMatch(download.content, /Studio North/);
});

test('each workflow rejects imports in another format', t => {
  const { service } = workspace(t);
  assert.throws(() => service.importCsv({ name: 'Notes.md', content: recapExample, agent: 'support-reply-desk' }), code('BAD_CSV'));
  assert.throws(() => service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'recap-desk' }), code('BAD_NOTES'));
  assert.throws(() => service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'prospect-brief-desk' }), code('BAD_CSV'));
  assert.throws(() => service.importCsv({ name: 'Prospects.csv', content: prospectExample, agent: 'follow-up-desk' }), code('BAD_CSV'));
});

test('new workflow records survive a restart and finish a saved grant', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-workflow-'));
  let store = openStore(join(dir, 'workspace.db'));
  t.after(() => { try { store.close(); } catch { /* Already closed. */ } rmSync(dir, { recursive: true, force: true }); });
  let service = createService(store, createModel());
  const input = service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'support-reply-desk' });
  const grant = service.grant({ inputIds: [input.id], tools: ['read_tickets', 'draft_replies', 'export_replies'] });
  store.close();
  store = openStore(join(dir, 'workspace.db'));
  service = createService(store, createModel());
  assert.equal(service.snapshot().imports[0].agent, 'support-reply-desk');
  assert.equal(service.snapshot().grants[0].agent, 'support-reply-desk');
  const { report } = await service.run({ grantId: grant.id });
  assert.equal(report.awaitingReply, 2);
  assert.deepEqual(service.snapshot().drafts.map(draft => draft.invoice_id), ['T-101', 'T-102']);
});

test('workflow tools, imports, and drafts cannot cross agent boundaries', async t => {
  const { service } = workspace(t);
  assert.throws(() => service.importCsv({ name: 'Notes.md', content: recapExample, agent: 'unknown-desk' }), code('BAD_AGENT'));
  const notes = service.importCsv({ name: 'Notes.md', content: recapExample, agent: 'recap-desk' });
  const tickets = service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'support-reply-desk' });
  assert.throws(() => service.grant({ inputIds: [notes.id], tools: ['read_invoices', 'draft_reminders'] }), code('BAD_TOOLS'));
  assert.throws(() => service.grant({ inputIds: [notes.id, tickets.id], tools: ['read_notes', 'draft_recap'] }), code('BAD_INPUTS'));
  assert.throws(() => service.grant({ inputIds: [notes.id], tools: ['draft_recap'] }), code('BAD_TOOLS'));

  const recapGrant = service.grant({ inputIds: [notes.id], tools: ['read_notes', 'draft_recap', 'export_recap'] });
  await service.run({ grantId: recapGrant.id });
  const recapDraft = service.snapshot().drafts[0];
  service.review(recapDraft.id, 'approved');
  const supportGrant = service.grant({ inputIds: [tickets.id], tools: ['read_tickets', 'export_replies'] });
  assert.throws(() => service.exportDrafts({ grantId: supportGrant.id, draftIds: [recapDraft.id] }), code('DRAFT_DENIED'));
});

test('local model drafting sends only workflow rows and validates every response', async t => {
  const payloads = [];
  let badNext = false;
  const url = await provider(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    payloads.push(payload);
    const schema = payload.response_format.json_schema;
    const key = Object.keys(schema.schema.properties)[0];
    const count = schema.schema.properties[key].minItems;
    res.setHeader('Content-Type', 'application/json');
    if (badNext) {
      return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        [key]: [{ row: 2, text: 'This row is out of order for the request.' }]
      }) } }] }));
    }
    const text = schema.name === 'recap_items'
      ? row => `Neutral recap line ${row}.`
      : schema.name === 'support_replies'
        ? () => 'We are checking your message and will share the next step.'
        : () => 'Reference the noted priorities and ask about the next decision.';
    const content = JSON.stringify({ [key]: Array.from({ length: count }, (_, index) => ({
      row: index + 1, text: text(index + 1)
    })) });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  const model = createModel({ url, name: 'fixture-model' });
  const { service } = workspace(t, model);

  const notes = service.importCsv({ name: 'Notes.md', content: recapExample, agent: 'recap-desk' });
  const recapGrant = service.grant({ inputIds: [notes.id], tools: ['read_notes', 'draft_recap'], maxDrafts: 2 });
  await service.run({ grantId: recapGrant.id, mode: 'local-model' });
  assert.deepEqual(service.snapshot().drafts.map(draft => draft.body), [
    'Decision: Neutral recap line 1.',
    'Action: Neutral recap line 2. (owner: Ada) (due: 2026-12-20)'
  ]);
  assert.equal(service.snapshot().runs[0].report.omittedDrafts, 1);

  const tickets = service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'support-reply-desk' });
  const supportGrant = service.grant({ inputIds: [tickets.id], tools: ['read_tickets', 'draft_replies'], maxDrafts: 1 });
  await service.run({ grantId: supportGrant.id, mode: 'local-model' });
  assert.match(service.snapshot().drafts[0].body, /^Hello Amara,\n\nWe are checking your message and will share the next step\./);

  const prospects = service.importCsv({ name: 'Prospects.csv', content: prospectExample, agent: 'prospect-brief-desk' });
  const prospectGrant = service.grant({ inputIds: [prospects.id], tools: ['read_prospects', 'draft_briefs'], maxDrafts: 2 });
  await service.run({ grantId: prospectGrant.id, mode: 'local-model' });
  const prospectDrafts = service.snapshot().drafts.filter(draft => draft.agent === 'prospect-brief-desk');
  assert.equal(prospectDrafts.length, 2);
  assert.match(prospectDrafts[0].body, /Outreach angle: Reference the noted priorities and ask about the next decision\./);

  const byName = name => payloads.find(payload => payload.response_format.json_schema.name === name);
  const recapPayload = byName('recap_items');
  assert.deepEqual(JSON.parse(recapPayload.messages[1].content), [
    { row: 1, kind: 'decision', text: 'Launch the new pricing page next Thursday' },
    { row: 2, kind: 'action', text: 'Draft the migration note for existing customers' }
  ]);
  assert.doesNotMatch(recapPayload.messages[1].content, /Weekly studio sync|Ada|Sam|2026-12-20|screenshots/);
  const supportPayload = byName('support_replies');
  const supportRows = JSON.parse(supportPayload.messages[1].content);
  assert.ok(supportRows.length >= 1);
  assert.deepEqual(Object.keys(supportRows[0]).sort(), ['age_days', 'message', 'priority', 'row']);
  assert.doesNotMatch(supportPayload.messages[1].content, /Amara|T-101|T-102|Ticket/);
  const prospectPayload = byName('prospect_briefs');
  const prospectRows = JSON.parse(prospectPayload.messages[1].content);
  assert.deepEqual(prospectRows[0], {
    row: 1,
    facts: ['Asked for a walkthrough of the local workspace', 'team of 6', 'wants to keep invoices on device'],
    questions: ['when do they need to decide?']
  });
  assert.doesNotMatch(prospectPayload.messages[1].content, /Studio North|Ada|Blue Room|Sam/);
  for (const payload of [recapPayload, supportPayload, prospectPayload]) {
    assert.equal(payload.response_format.type, 'json_schema');
    assert.equal(payload.response_format.json_schema.strict, true);
    assert.equal(payload.tools, undefined);
  }

  badNext = true;
  const failingGrant = service.grant({ inputIds: [notes.id], tools: ['read_notes', 'draft_recap'] });
  await assert.rejects(service.run({ grantId: failingGrant.id, mode: 'local-model' }), code('MODEL_OUTPUT_INVALID'));
  assert.equal(service.snapshot().drafts.filter(draft => draft.agent === 'recap-desk').length, 2);
  assert.equal(service.snapshot().runs[0].state, 'failed');
});

test('local AI activation is scoped to the grant agent and templates stay available', async t => {
  const seen = [];
  const activation = {
    configured: true,
    async sync() { return {}; },
    require(agent) {
      seen.push(agent);
      if (agent !== 'recap-desk') {
        throw new HandoffError('ACTIVATION_REQUIRED', 'Activate this device before using local AI.', 403);
      }
    }
  };
  const model = {
    async complete(spec) {
      return spec.rows.map((_, index) => `Neutral recap line ${index + 1}.`);
    }
  };
  const { service } = workspace(t, model, activation);
  const notes = service.importCsv({ name: 'Notes.md', content: recapExample, agent: 'recap-desk' });
  const recapGrant = service.grant({ inputIds: [notes.id], tools: ['read_notes', 'draft_recap'] });
  await service.run({ grantId: recapGrant.id, mode: 'local-model' });
  assert.match(service.snapshot().drafts[0].body, /Neutral recap line 1/);

  const tickets = service.importCsv({ name: 'Tickets.csv', content: supportExample, agent: 'support-reply-desk' });
  const supportGrant = service.grant({ inputIds: [tickets.id], tools: ['read_tickets', 'draft_replies'] });
  const before = service.snapshot();
  await assert.rejects(service.run({ grantId: supportGrant.id, mode: 'local-model' }), code('ACTIVATION_REQUIRED'));
  const blocked = service.snapshot();
  assert.equal(blocked.runs.length, before.runs.length);
  assert.equal(blocked.grants.find(grant => grant.id === supportGrant.id).used_runs, 0);
  assert.ok(seen.includes('support-reply-desk'));

  await service.run({ grantId: supportGrant.id, mode: 'template' });
  assert.ok(service.snapshot().drafts.some(draft => draft.agent === 'support-reply-desk'));
});
