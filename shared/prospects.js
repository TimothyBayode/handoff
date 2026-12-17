import { dateDay } from './invoices.js';
import { parseTable } from './csv-table.js';
import { textItemsSchema, parseTextItems } from './model-spec.js';

export const PROSPECT_HEADER = ['prospect_id', 'company', 'contact', 'notes'];
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

function splitNotes(notes, id) {
  const facts = [], questions = [];
  let angle = null;
  for (const raw of notes.split(/[\n;|]+/)) {
    const fragment = raw.trim().replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, '').replace(/\s+/g, ' ').trim();
    if (!fragment) continue;
    let match;
    if ((match = fragment.match(/^(?:open\s+question|question|q)\s*:\s*(.+)$/i))) {
      const value = match[1].trim();
      if (!value || value.length > 300 || CONTROL.test(value)) throw new Error(`Prospect ${id} has an invalid open question.`);
      questions.push(value);
    } else if ((match = fragment.match(/^(?:angle|outreach|next\s+step)\s*:\s*(.+)$/i))) {
      const value = match[1].trim();
      if (!value || value.length > 300 || CONTROL.test(value)) throw new Error(`Prospect ${id} has an invalid outreach angle.`);
      angle = value;
    } else if (/\?$/.test(fragment)) {
      if (fragment.length > 300) throw new Error(`Prospect ${id} has an overly long question.`);
      questions.push(fragment);
    } else {
      if (fragment.length > 300) throw new Error(`Prospect ${id} has an overly long note.`);
      facts.push(fragment);
    }
  }
  if (!facts.length && !questions.length && !angle) throw new Error(`Prospect ${id} needs at least one note.`);
  return { facts, questions, angle };
}

export function parseProspects(content) {
  const rows = parseTable(content, PROSPECT_HEADER, { emptyMessage: 'Add at least one prospect below the header.' });
  const seen = new Set();
  const items = rows.map((values, index) => {
    const row = index + 2;
    const [id, company, contact, notes] = values.map(value => value.trim());
    if (!/^[\p{L}\p{N}_.-]{1,64}$/u.test(id)) throw new Error(`Row ${row} needs a valid prospect ID.`);
    if (seen.has(id)) throw new Error(`Prospect ${id} appears more than once.`);
    seen.add(id);
    for (const [label, value, max] of [['company', company, 160], ['contact', contact, 160], ['notes', notes, 1000]]) {
      if (!value || value.length > max || CONTROL.test(value)) {
        throw new Error(`Prospect ${id} needs a ${label} of at most ${max} characters.`);
      }
    }
    const parsed = splitNotes(notes, id);
    return { id, company, contact, notes, ...parsed, sourceRow: row };
  });
  return { items, count: items.length };
}

export function planProspects(groups) {
  const prospects = groups.flatMap(({ input, parsed }) => parsed.items.map(prospect => ({
    ...prospect, inputId: input.id, inputName: input.name
  })));
  const seen = new Set();
  for (const prospect of prospects) {
    if (seen.has(prospect.id)) throw new Error(`Selected imports repeat prospect ${prospect.id}. Choose a different set.`);
    seen.add(prospect.id);
  }
  const report = {
    today: null,
    total: prospects.length,
    withQuestions: prospects.filter(prospect => prospect.questions.length > 0).length,
    withExplicitAngle: prospects.filter(prospect => prospect.angle).length
  };
  const candidates = prospects.map(prospect => ({
    itemId: prospect.id, itemLabel: prospect.company, sourceRow: prospect.sourceRow, kind: 'brief',
    inputId: prospect.inputId, inputName: prospect.inputName,
    meta: {
      prospectId: prospect.id, company: prospect.company, contact: prospect.contact,
      facts: prospect.facts, questions: prospect.questions,
      explicitAngle: prospect.angle, outreachAngle: null
    },
    raw: prospect
  }));
  return { report, candidates };
}

function templateAngle(candidate) {
  const { explicitAngle, facts, questions } = candidate.meta;
  if (explicitAngle) return explicitAngle;
  const fact = facts[0], question = questions[0];
  if (fact && question) return `Reference "${fact}" and ask: ${question}`;
  if (fact) return `Reference "${fact}" and ask which outcome matters most.`;
  if (question) return `Open with a question about: ${question}`;
  return 'Ask which outcome matters most this quarter.';
}

export function composeProspectBrief(candidate, modelText) {
  const outreachAngle = modelText ?? templateAngle(candidate);
  const { company, contact, facts, questions } = candidate.meta;
  const list = (values, fallback) => values.length ? values.map(value => `- ${value}`).join('\n') : `- ${fallback}`;
  const body = [
    `Prospect: ${company} (${contact})`,
    'Facts:',
    list(facts, 'None noted.'),
    'Open questions:',
    list(questions, 'None noted.'),
    `Outreach angle: ${outreachAngle}`
  ].join('\n');
  return { body, meta: { ...candidate.meta, outreachAngle } };
}

export function prospectExportBlock(draft) {
  return `${draft.body}\nSource: ${draft.inputName || 'import'} row ${draft.sourceRow}`;
}

export function prospectModelSpec(candidates) {
  return {
    name: 'prospect_briefs',
    system: 'Write one concise outreach angle for each prospect, in one sentence up to 240 characters, using only the supplied facts and open questions. Do not invent facts, budgets, timelines, or contacts. Return one text per row. Return JSON only.',
    rows: candidates.map((candidate, index) => ({
      row: index + 1, facts: candidate.meta.facts, questions: candidate.meta.questions
    })),
    schema: textItemsSchema(candidates.length, { minLength: 12, maxLength: 280 }),
    parse: value => parseTextItems(value, candidates.length, { min: 12, max: 280, message: 'The model returned an invalid prospect angle.' })
  };
}

export const prospectExample = `prospect_id,company,contact,notes
P-101,Studio North,Ada,Asked for a walkthrough of the local workspace; team of 6; wants to keep invoices on device; open question: when do they need to decide?
P-102,Blue Room,Sam,Next step: share the pricing page; evaluating before their January planning; budget not confirmed
`;

export { dateDay };
