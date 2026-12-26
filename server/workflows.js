import { demand } from './errors.js';
import { parseCsv, followUps, formatAmount } from '../shared/invoices.js';
import { parseNotes, recapCandidates, composeRecap, recapExportBlock, recapModelSpec } from '../shared/recap.js';
import { parseTickets, planTickets, composeSupportReply, supportExportBlock, supportModelSpec } from '../shared/tickets.js';
import { parseProspects, planProspects, composeProspectBrief, prospectExportBlock, prospectModelSpec } from '../shared/prospects.js';

export function parseMeta(meta) {
  try {
    const value = JSON.parse(meta || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

const followUpDesk = {
  id: 'follow-up-desk',
  version: '1',
  exportFilename: 'handoff-follow-ups',
  parseErrorCode: 'BAD_CSV',
  tools: Object.freeze({
    all: Object.freeze(['read_invoices', 'draft_reminders', 'export_drafts']),
    read: 'read_invoices',
    draft: 'draft_reminders',
    export: 'export_drafts'
  }),
  parse(content) {
    const items = parseCsv(content);
    return { items, count: items.length };
  },
  plan(groups, today) {
    const invoices = groups.flatMap(({ input, parsed }) => parsed.items.map(invoice => ({
      ...invoice, inputId: input.id, inputName: input.name
    })));
    demand(new Set(invoices.map(invoice => invoice.id)).size === invoices.length,
      'DUPLICATE_INVOICE', 'Selected registers repeat an invoice ID. Choose a non-overlapping set.');
    const report = followUps(invoices, today);
    const candidates = report.due.map(invoice => ({
      itemId: invoice.id,
      itemLabel: invoice.customer,
      sourceRow: invoice.sourceRow,
      inputId: invoice.inputId,
      inputName: invoice.inputName,
      kind: 'reminder',
      meta: {
        invoiceId: invoice.id,
        customer: invoice.customer,
        amountStroops: invoice.amountStroops,
        dueDate: invoice.dueDate,
        overdueDays: invoice.overdueDays
      },
      raw: invoice
    }));
    return { report, candidates };
  },
  templateText() {
    return 'Could you share an update when you have a moment?';
  },
  async draftWithModel(model, candidates, signal) {
    const drafts = await model.draft(candidates.map(candidate => candidate.raw), signal);
    demand(Array.isArray(drafts) && drafts.length === candidates.length,
      'MODEL_OUTPUT_INVALID', 'The model did not return the requested drafts.', 502);
    return drafts.map((draft, index) => {
      demand(draft?.invoiceId === candidates[index].itemId && typeof draft.question === 'string',
        'MODEL_OUTPUT_INVALID', 'The model returned an unexpected row or invalid follow-up question.', 502);
      return draft.question;
    });
  },
  compose(candidate, text) {
    const { invoiceId, customer, amountStroops, dueDate } = candidate.meta;
    const body = `Hello ${customer}, a quick reminder about invoice ${invoiceId} for ${formatAmount(amountStroops)} Pi, due ${dueDate}. ${text} Thank you.`;
    return { body, meta: { ...candidate.meta } };
  },
  exportBlock(draft) {
    return `Invoice ${draft.invoice_id}\nSource: imported row ${draft.source_row}\n\n${draft.body}`;
  }
};

const recapDesk = {
  id: 'recap-desk',
  version: '1',
  exportFilename: 'handoff-recap',
  parseErrorCode: 'BAD_NOTES',
  tools: Object.freeze({
    all: Object.freeze(['read_notes', 'draft_recap', 'export_recap']),
    read: 'read_notes',
    draft: 'draft_recap',
    export: 'export_recap'
  }),
  parse(content) {
    return parseNotes(content);
  },
  plan(groups, today) {
    const { report, candidates } = recapCandidates(groups);
    report.today = today;
    return { report, candidates };
  },
  templateText(candidate) {
    return candidate.meta.text;
  },
  async draftWithModel(model, candidates, signal) {
    const spec = recapModelSpec(candidates);
    return model.complete({ ...spec, maxTokens: 32 + candidates.length * 80 }, signal);
  },
  compose(candidate, text) {
    return composeRecap(candidate, text);
  },
  exportBlock(draft, inputName) {
    return recapExportBlock({ body: draft.body, sourceRow: draft.source_row }, inputName);
  }
};

const supportReplyDesk = {
  id: 'support-reply-desk',
  version: '1',
  exportFilename: 'handoff-support-replies',
  parseErrorCode: 'BAD_CSV',
  tools: Object.freeze({
    all: Object.freeze(['read_tickets', 'draft_replies', 'export_replies']),
    read: 'read_tickets',
    draft: 'draft_replies',
    export: 'export_replies'
  }),
  parse(content) {
    return parseTickets(content);
  },
  plan(groups, today) {
    const ids = groups.flatMap(({ parsed }) => parsed.items.map(ticket => ticket.id));
    demand(new Set(ids).size === ids.length,
      'DUPLICATE_TICKET', 'Selected imports repeat a ticket ID. Choose a non-overlapping set.');
    return planTickets(groups, today);
  },
  templateText() {
    return null;
  },
  async draftWithModel(model, candidates, signal) {
    const spec = supportModelSpec(candidates);
    return model.complete({ ...spec, maxTokens: 32 + candidates.length * 110 }, signal);
  },
  compose(candidate, text) {
    return composeSupportReply(candidate, text ?? null);
  },
  exportBlock(draft, inputName) {
    const meta = parseMeta(draft.meta);
    return supportExportBlock({
      body: draft.body, sourceRow: draft.source_row, inputName,
      meta: { ...meta, ticketId: meta.ticketId ?? draft.invoice_id, customer: meta.customer ?? draft.customer }
    });
  }
};

const prospectBriefDesk = {
  id: 'prospect-brief-desk',
  version: '1',
  exportFilename: 'handoff-prospect-briefs',
  parseErrorCode: 'BAD_CSV',
  tools: Object.freeze({
    all: Object.freeze(['read_prospects', 'draft_briefs', 'export_briefs']),
    read: 'read_prospects',
    draft: 'draft_briefs',
    export: 'export_briefs'
  }),
  parse(content) {
    return parseProspects(content);
  },
  plan(groups, today) {
    const ids = groups.flatMap(({ parsed }) => parsed.items.map(prospect => prospect.id));
    demand(new Set(ids).size === ids.length,
      'DUPLICATE_PROSPECT', 'Selected imports repeat a prospect ID. Choose a non-overlapping set.');
    const result = planProspects(groups);
    result.report.today = today;
    return result;
  },
  templateText() {
    return null;
  },
  async draftWithModel(model, candidates, signal) {
    const spec = prospectModelSpec(candidates);
    return model.complete({ ...spec, maxTokens: 32 + candidates.length * 110 }, signal);
  },
  compose(candidate, text) {
    return composeProspectBrief(candidate, text ?? null);
  },
  exportBlock(draft, inputName) {
    return prospectExportBlock({ body: draft.body, sourceRow: draft.source_row, inputName });
  }
};

const LIST = [followUpDesk, recapDesk, supportReplyDesk, prospectBriefDesk];

export const DEFAULT_WORKFLOW_ID = 'follow-up-desk';
export const WORKFLOWS = Object.freeze(Object.fromEntries(LIST.map(workflow => [workflow.id, workflow])));
export const LOCAL_WORKFLOW_IDS = Object.freeze(LIST.map(workflow => workflow.id));

export function findWorkflow(id) {
  return typeof id === 'string' && Object.hasOwn(WORKFLOWS, id) ? WORKFLOWS[id] : null;
}

export function getWorkflow(id) {
  const workflow = findWorkflow(id);
  demand(workflow, 'BAD_AGENT', 'Choose a supported hosted agent.');
  return workflow;
}
