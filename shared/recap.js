import { dateDay } from './invoices.js';
import { textItemsSchema, parseTextItems } from './model-spec.js';

const MAX_TEXT_BYTES = 256 * 1024;
const MAX_ITEMS = 500;
const MAX_LINE_LENGTH = 400;
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const KINDS = ['decision', 'action', 'question'];

function cleanLine(line) {
  return line.trim().replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, '').replace(/\*\*|__/g, '').trim();
}

function cleanText(value, message) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text || text.length > MAX_LINE_LENGTH || CONTROL.test(text)) throw new Error(message);
  return text;
}

export function parseNotes(content) {
  if (typeof content !== 'string' || new TextEncoder().encode(content).length > MAX_TEXT_BYTES) {
    throw new Error('Choose notes smaller than 256 KB.');
  }
  const lines = content.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  if (lines.length > 4000) throw new Error('Split these notes into files smaller than 4000 lines.');
  const items = [];
  const context = { title: null, date: null, attendees: [] };
  for (let index = 0; index < lines.length; index++) {
    const line = cleanLine(lines[index]);
    if (!line) continue;
    const lineNumber = index + 1;
    let match;
    if (!context.title && (match = line.match(/^#+\s+(.+)$/))) {
      context.title = cleanText(match[1], `Line ${lineNumber} needs a valid meeting title.`).slice(0, 160);
      continue;
    }
    if (!context.title && (match = line.match(/^(?:meeting|title|subject)\s*:\s*(.+)$/i))) {
      context.title = cleanText(match[1], `Line ${lineNumber} needs a valid meeting title.`).slice(0, 160);
      continue;
    }
    if (!context.date && (match = line.match(/^date\s*:\s*(.+)$/i))) {
      const value = match[1].trim();
      if (!value || value.length > 80 || CONTROL.test(value)) throw new Error(`Line ${lineNumber} needs a valid meeting date.`);
      context.date = value;
      continue;
    }
    if (!context.attendees.length && (match = line.match(/^(?:attendees|present|participants)\s*:\s*(.+)$/i))) {
      const values = match[1].split(/[,;]/).map(value => value.trim()).filter(Boolean);
      if (!values.length || values.length > 50 || values.some(value => value.length > 80 || CONTROL.test(value))) {
        throw new Error(`Line ${lineNumber} needs a valid attendee list.`);
      }
      context.attendees = values;
      continue;
    }
    let kind = null, text = '';
    if ((match = line.match(/^(?:decision|decided)\s*[:\-–—]\s*(.+)$/i))) { kind = 'decision'; text = match[1]; }
    else if ((match = line.match(/^(?:action(?:\s+item)?|todo|to\s+do|next\s+step)\s*[:\-–—]\s*(.+)$/i))) { kind = 'action'; text = match[1]; }
    else if ((match = line.match(/^(?:open\s+question|question|open)\s*[:\-–—]\s*(.+)$/i))) { kind = 'question'; text = match[1]; }
    else if (/\?\s*$/.test(line)) { kind = 'question'; text = line; }
    if (!kind) continue;
    const meta = { kind, text: '', line: lineNumber, owner: null, due: null };
    if (kind === 'action') {
      let value = text.trim();
      const due = value.match(/(?:^|\s)(?:due|by)\s+(\d{4}-\d{2}-\d{2})\b/i);
      if (due) {
        try { dateDay(due[1]); } catch { throw new Error(`Line ${lineNumber} has an invalid due date.`); }
        meta.due = due[1];
        const start = due.index + (due[0].startsWith(' ') ? 1 : 0);
        value = (value.slice(0, start) + value.slice(due.index + due[0].length)).trim();
      }
      const owner = value.match(/(?:^|\s)@([\p{L}\p{N}_.-]{1,40})(?=\s|$)/u);
      if (owner) {
        meta.owner = owner[1];
        const start = owner.index + (owner[0].startsWith(' ') ? 1 : 0);
        value = (value.slice(0, start) + value.slice(start + owner[1].length + 1)).trim();
      }
      text = value.replace(/\s{2,}/g, ' ').replace(/[;,]+$/, '').trim();
    }
    meta.text = cleanText(text, `Line ${lineNumber} has an invalid or empty recap item.`);
    if (items.length >= MAX_ITEMS) throw new Error('These notes contain more than 500 recap items.');
    items.push(meta);
  }
  if (!items.length) throw new Error('Add at least one Decision:, Action:, or question line to the notes.');
  return { items, count: items.length, context };
}

export function recapCandidates(groups) {
  const entries = groups.flatMap(({ input, parsed }) => parsed.items.map(item => ({
    ...item, inputId: input.id, inputName: input.name
  })));
  const ordered = KINDS.flatMap(kind => entries.filter(item => item.kind === kind));
  const contexts = groups.map(({ input, parsed }) => ({
    input: input.name, title: parsed.context.title, date: parsed.context.date, attendees: parsed.context.attendees
  }));
  const report = {
    today: null,
    total: entries.length,
    decisions: entries.filter(item => item.kind === 'decision').length,
    actions: entries.filter(item => item.kind === 'action').length,
    openQuestions: entries.filter(item => item.kind === 'question').length,
    contexts
  };
  const candidates = ordered.map(item => ({
    itemId: `L${item.line}`, itemLabel: item.kind, sourceRow: item.line, kind: item.kind,
    inputId: item.inputId, inputName: item.inputName,
    meta: { kind: item.kind, text: item.text, owner: item.owner, due: item.due, line: item.line },
    raw: item
  }));
  return { report, candidates };
}

export function composeRecap(candidate, modelText) {
  const text = modelText ?? candidate.meta.text;
  const label = candidate.kind === 'decision' ? 'Decision' : candidate.kind === 'action' ? 'Action' : 'Open question';
  const suffix = candidate.kind === 'action'
    ? `${candidate.meta.owner ? ` (owner: ${candidate.meta.owner})` : ''}${candidate.meta.due ? ` (due: ${candidate.meta.due})` : ''}`
    : '';
  return { body: `${label}: ${text}${suffix}`, meta: { ...candidate.meta, text } };
}

export function recapExportBlock(draft, inputName) {
  return `${draft.body}\nSource: ${inputName || 'import'} line ${draft.sourceRow}`;
}

export function recapModelSpec(candidates) {
  return {
    name: 'recap_items',
    system: 'Rewrite each meeting item as one concise, neutral recap line. Preserve its meaning. Do not add names, dates, amounts, decisions, or promises. Return one text per row. Return JSON only.',
    rows: candidates.map((candidate, index) => ({ row: index + 1, kind: candidate.kind, text: candidate.meta.text })),
    schema: textItemsSchema(candidates.length, { minLength: 2, maxLength: 240 }),
    parse: value => parseTextItems(value, candidates.length, { min: 2, max: 240, message: 'The model returned an invalid recap line.' })
  };
}

export const recapExample = `Meeting: Weekly studio sync
Date: 2026-12-17
Attendees: Ada, Sam

Decision: Launch the new pricing page next Thursday
Action: Draft the migration note for existing customers @Ada due 2026-12-20
Question: Which marketplace listings need new screenshots?
`;
