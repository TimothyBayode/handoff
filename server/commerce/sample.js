import { demand } from '../errors.js';
import { formatAmount, sampleCsv } from '../../shared/invoices.js';
import { recapExample } from '../../shared/recap.js';
import { supportExample } from '../../shared/tickets.js';
import { prospectExample } from '../../shared/prospects.js';
import { WORKFLOWS } from '../workflows.js';

export const PUBLIC_SAMPLE_ID = 'shared-studio-sample-v1';
export const PUBLIC_SAMPLE_TODAY = '2026-12-17';
export const PUBLIC_SAMPLE_TITLE = 'Shared studio sample brief';

const FIXTURES = Object.freeze({
  'follow-up-desk': { name: 'studio-invoices.csv', content: sampleCsv(PUBLIC_SAMPLE_TODAY) },
  'recap-desk': { name: 'weekly-studio-sync.md', content: recapExample },
  'support-reply-desk': { name: 'studio-support-tickets.csv', content: supportExample },
  'prospect-brief-desk': { name: 'studio-prospects.csv', content: prospectExample }
});

const MAX_SAMPLE_DRAFTS = 5;

const SHAPE_LABELS = Object.freeze({
  'follow-up-desk': 'Each reminder includes a review question and greeting',
  'recap-desk': 'Each recap line keeps its item kind, owner, and due date',
  'support-reply-desk': 'Each reply keeps a greeting, ticket reference, and review question',
  'prospect-brief-desk': 'Each brief keeps facts, open questions, and an outreach angle'
});

export function normalizeRevision(value) {
  demand(typeof value === 'string', 'BAD_REVISION', 'Describe the change you want in one short note.');
  const text = value.replace(/\s+/g, ' ').trim();
  demand(text.length >= 3 && text.length <= 280 && !/[\x00-\x1f\x7f]/.test(text),
    'BAD_REVISION', 'Keep the revision request between 3 and 280 characters.');
  return text;
}

function qualityReport(agentId, workflow, selected, blocks, candidates, fixtureName) {
  const coverage = selected.length > 0 && selected.length === Math.min(candidates.length, MAX_SAMPLE_DRAFTS);
  const grounded = selected.every((candidate, index) => {
    const { meta } = candidate;
    const block = blocks[index];
    const sourceMarker = meta.line ?? meta.sourceRow ?? candidate.sourceRow;
    const hasSource = agentId === 'follow-up-desk'
      ? block.includes(`Source: imported row ${sourceMarker}`)
      : block.includes(`Source: ${fixtureName} ${agentId === 'recap-desk' ? 'line' : 'row'} ${sourceMarker}`);
    if (!hasSource) return false;
    if (agentId === 'follow-up-desk') {
      return block.includes(`Invoice ${meta.invoiceId}`) &&
        block.includes(`Hello ${meta.customer}`) &&
        block.includes(formatAmount(meta.amountStroops)) && block.includes(meta.dueDate);
    }
    if (agentId === 'recap-desk') {
      const label = meta.kind === 'decision' ? 'Decision' : meta.kind === 'action' ? 'Action' : 'Open question';
      return block.startsWith(`${label}: ${meta.text}`);
    }
    if (agentId === 'support-reply-desk') {
      return block.includes(`Ticket ${meta.ticketId} — ${meta.priority} priority`) &&
        block.includes(`Customer: ${meta.customer}`) && block.includes(meta.ticketId);
    }
    return block.includes(`Prospect: ${meta.company} (${meta.contact})`) &&
      block.includes('Facts:') && block.includes('Open questions:');
  });
  const shape = agentId === 'follow-up-desk'
    ? selected.every((_, index) => blocks[index].includes(workflow.templateText()) &&
      /Hello .+, a quick reminder about invoice .+ Thank you\./.test(blocks[index]))
    : agentId === 'recap-desk'
      ? selected.every((candidate, index) => candidate.kind !== 'action' ||
        ((!candidate.meta.owner || blocks[index].includes(`owner: ${candidate.meta.owner}`)) &&
          (!candidate.meta.due || blocks[index].includes(`due: ${candidate.meta.due}`))))
      : agentId === 'support-reply-desk'
        ? selected.every((candidate, index) => blocks[index].includes(`Thank you for reaching out about ticket ${candidate.meta.ticketId}`) &&
          blocks[index].includes('Could you share any additional details'))
        : selected.every((_, index) => blocks[index].includes('Outreach angle:'));
  const checks = [
    {
      id: 'coverage',
      label: `Drafted ${selected.length} of ${candidates.length} qualifying sample items`,
      passed: coverage
    },
    {
      id: 'grounding',
      label: 'Every draft cites its source row or line and keeps the sample item fields',
      passed: grounded
    },
    {
      id: 'shape',
      label: SHAPE_LABELS[agentId],
      passed: shape
    }
  ];
  return { passed: checks.filter(check => check.passed).length, total: checks.length, checks };
}

export function runWorkflowSample(agentId) {
  const workflow = WORKFLOWS[agentId];
  demand(workflow, 'AGENT_NOT_FOUND', 'This bot is not available.', 404);
  const fixture = FIXTURES[agentId];
  demand(fixture, 'AGENT_NOT_FOUND', 'This bot is not available.', 404);
  const started = performance.now();
  const parsed = workflow.parse(fixture.content);
  const { report, candidates } = workflow.plan(
    [{ input: { id: PUBLIC_SAMPLE_ID, name: fixture.name }, parsed }],
    PUBLIC_SAMPLE_TODAY
  );
  const selected = candidates.slice(0, MAX_SAMPLE_DRAFTS);
  const blocks = selected.map(candidate => {
    const text = workflow.templateText(candidate);
    const item = workflow.compose(candidate, text);
    return workflow.exportBlock({
      invoice_id: candidate.itemId,
      customer: candidate.itemLabel,
      source_row: candidate.sourceRow,
      body: item.body,
      meta: JSON.stringify(item.meta ?? candidate.meta ?? {}),
      input_name: fixture.name
    }, fixture.name);
  });
  const content = blocks.join('\n\n--------------------\n\n');
  const quality = qualityReport(agentId, workflow, selected, blocks, candidates, fixture.name);
  const deliveryMs = Math.max(0, Math.round(performance.now() - started));
  return {
    id: PUBLIC_SAMPLE_ID,
    agent: agentId,
    itemCount: selected.length,
    report,
    quality,
    delivery_ms: deliveryMs,
    content
  };
}

export function sampleComparison(agents) {
  return {
    id: PUBLIC_SAMPLE_ID,
    title: PUBLIC_SAMPLE_TITLE,
    today: PUBLIC_SAMPLE_TODAY,
    basis: 'Deterministic server-side template composition on fixed public sample inputs. Delivery time is measured server processing for this run only and excludes network and Pi checkout.',
    comparisons: agents.map(agent => {
      const run = runWorkflowSample(agent.id);
      return {
        id: agent.id,
        title: agent.title,
        description: agent.description,
        category: agent.category,
        author: agent.author,
        price: agent.price,
        delivery_ms: run.delivery_ms,
        quality: run.quality,
        itemCount: run.itemCount,
        report: run.report,
        content: run.content
      };
    })
  };
}
