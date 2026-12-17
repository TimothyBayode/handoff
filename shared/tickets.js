import { dateDay } from './invoices.js';
import { parseTable } from './csv-table.js';
import { textItemsSchema, parseTextItems } from './model-spec.js';

export const TICKET_HEADER = ['ticket_id', 'customer', 'message', 'received_at', 'status'];
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const URGENT = /\b(?:refund|charged twice|unauthori[sz]ed|fraud|scam|locked out|can'?t (?:log|sign) in|cannot (?:log|sign) in|not working|missing|failed|urgent|asap)\b/i;

export function parseTickets(content) {
  const rows = parseTable(content, TICKET_HEADER, { emptyMessage: 'Add at least one ticket below the header.' });
  const seen = new Set();
  const items = rows.map((values, index) => {
    const row = index + 2;
    const [id, customer, message, receivedAt, status] = values.map(value => value.trim());
    if (!/^[\p{L}\p{N}_.-]{1,64}$/u.test(id)) throw new Error(`Row ${row} needs a valid ticket ID.`);
    if (seen.has(id)) throw new Error(`Ticket ${id} appears more than once.`);
    seen.add(id);
    if (!customer || customer.length > 160 || /[\x00-\x1f\x7f]/.test(customer)) {
      throw new Error(`Ticket ${id} needs a customer label of at most 160 characters.`);
    }
    const cleanMessage = message.replace(/\s+/g, ' ').trim();
    if (!cleanMessage || cleanMessage.length > 1000 || CONTROL.test(cleanMessage)) {
      throw new Error(`Ticket ${id} needs a message of at most 1000 characters.`);
    }
    try { dateDay(receivedAt); } catch { throw new Error(`Ticket ${id} has an invalid received date.`); }
    if (!['open', 'waiting', 'closed'].includes(status)) throw new Error(`Ticket ${id} has an unknown status.`);
    return { id, customer, message: cleanMessage, receivedAt, status, sourceRow: row };
  });
  return { items, count: items.length };
}

const RANK = { high: 0, medium: 1, low: 2 };

export function planTickets(groups, today) {
  const todayDay = dateDay(today);
  const tickets = groups.flatMap(({ input, parsed }) => parsed.items.map(ticket => ({
    ...ticket, inputId: input.id, inputName: input.name
  })));
  const seen = new Set();
  for (const ticket of tickets) {
    if (seen.has(ticket.id)) throw new Error(`Selected imports repeat ticket ${ticket.id}. Choose a non-overlapping set.`);
    seen.add(ticket.id);
  }
  const queue = tickets.filter(ticket => ticket.status === 'open').map(ticket => {
    const ageDays = Math.max(0, todayDay - dateDay(ticket.receivedAt));
    const urgent = URGENT.test(ticket.message);
    const priority = urgent || ageDays >= 3 ? 'high' : ageDays >= 1 ? 'medium' : 'low';
    return { ...ticket, ageDays, urgent, priority };
  }).sort((a, b) => RANK[a.priority] - RANK[b.priority] || b.ageDays - a.ageDays || a.id.localeCompare(b.id));
  const report = {
    today,
    total: tickets.length,
    awaitingReply: queue.length,
    high: queue.filter(ticket => ticket.priority === 'high').length,
    medium: queue.filter(ticket => ticket.priority === 'medium').length,
    low: queue.filter(ticket => ticket.priority === 'low').length,
    waiting: tickets.filter(ticket => ticket.status === 'waiting').length,
    closed: tickets.filter(ticket => ticket.status === 'closed').length
  };
  const candidates = queue.map(ticket => ({
    itemId: ticket.id, itemLabel: ticket.customer, sourceRow: ticket.sourceRow, kind: 'reply',
    inputId: ticket.inputId, inputName: ticket.inputName,
    meta: {
      ticketId: ticket.id, customer: ticket.customer, receivedAt: ticket.receivedAt,
      ageDays: ticket.ageDays, priority: ticket.priority, urgent: ticket.urgent
    },
    raw: ticket
  }));
  return { report, candidates };
}

function excerpt(message) {
  const oneLine = message.replace(/\s+/g, ' ').trim();
  return oneLine.length > 180 ? `${oneLine.slice(0, 177)}...` : oneLine;
}

export function composeSupportReply(candidate, modelText) {
  const meta = candidate.meta;
  if (modelText) {
    return { body: `Hello ${meta.customer},\n\n${modelText}\n\nThank you.`, meta };
  }
  const quoted = excerpt(candidate.raw.message);
  return {
    body: `Hello ${meta.customer},\n\nThank you for reaching out about ticket ${meta.ticketId}. We have noted your message: "${quoted}". Could you share any additional details that would help us look into this?\n\nThank you.`,
    meta
  };
}

export function supportExportBlock(draft) {
  return `Ticket ${draft.meta.ticketId} — ${draft.meta.priority} priority\nCustomer: ${draft.meta.customer}\nSource: ${draft.inputName || 'import'} row ${draft.sourceRow}\n\n${draft.body}`;
}

export function supportModelSpec(candidates) {
  return {
    name: 'support_replies',
    system: 'Write one short, calm customer support reply body for each row in one or two sentences, up to 240 characters. Acknowledge the message and ask for one helpful detail if needed. Do not promise refunds, compensation, approval, or delivery dates. Do not include a greeting or sign-off. Return one text per row. Return JSON only.',
    rows: candidates.map((candidate, index) => ({
      row: index + 1, priority: candidate.meta.priority, age_days: candidate.meta.ageDays,
      message: candidate.raw.message
    })),
    schema: textItemsSchema(candidates.length, { minLength: 15, maxLength: 280 }),
    parse: value => parseTextItems(value, candidates.length, { min: 15, max: 280, message: 'The model returned an invalid support reply.' })
  };
}

export const supportExample = `ticket_id,customer,message,received_at,status
T-101,Amara,"I was charged twice and cannot access my download",2026-12-10,open
T-102,Studio North,Can you send an invoice copy?,2026-12-16,open
T-103,Blue Room,"Thanks, that fixed it",2026-12-16,closed
`;
