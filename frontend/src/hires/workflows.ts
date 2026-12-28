export type HostedWorkflowId =
  | 'follow-up-desk'
  | 'recap-desk'
  | 'support-reply-desk'
  | 'prospect-brief-desk'

export type HostedWorkflow = {
  id: HostedWorkflowId
  title: string
  category: string
  description: string
  inputLabel: string
  inputHelp: string
  defaultName: string
  fileAccept: string
  placeholder: string
}

export const HOSTED_WORKFLOWS: HostedWorkflow[] = [
  {
    id: 'follow-up-desk',
    title: 'Follow-up Desk',
    category: 'Productivity',
    description: 'Turns overdue unpaid invoices into source-linked reminders.',
    inputLabel: 'Invoice CSV',
    inputHelp: 'Columns: invoice_id, customer, amount_pi, due_date, status. Dates use YYYY-MM-DD; status is unpaid, paid, or void. Unpaid invoices due today or earlier qualify (up to 5 drafts).',
    defaultName: 'invoices.csv',
    fileAccept: '.csv,text/csv',
    placeholder: 'invoice_id,customer,amount_pi,due_date,status\nINV-101,Studio North,12.5,2026-11-20,unpaid\nINV-102,Amara,8,2026-11-28,paid',
  },
  {
    id: 'recap-desk',
    title: 'Recap Desk',
    category: 'Writing & Content',
    description: 'Turns meeting notes into decisions, actions, and open questions.',
    inputLabel: 'Meeting notes',
    inputHelp: 'Plain text or Markdown. Optional Meeting:, Date:, and Attendees: context lines; lines starting with Decision:, Action:, Question:, or ending in ? become items (up to 5 drafts). Actions may carry @owner and due YYYY-MM-DD.',
    defaultName: 'meeting-notes.md',
    fileAccept: '.md,.txt,text/plain,text/markdown',
    placeholder: 'Meeting: Weekly studio sync\nDate: 2026-12-17\n\nDecision: Launch the new pricing page next Thursday\nAction: Draft the migration note @Ada due 2026-12-20\nQuestion: Which listings need new screenshots?',
  },
  {
    id: 'support-reply-desk',
    title: 'Support Reply Desk',
    category: 'Customer Service',
    description: 'Ranks open tickets and drafts source-linked replies for review.',
    inputLabel: 'Support ticket CSV',
    inputHelp: 'Columns: ticket_id, customer, message, received_at, status. Status is open, waiting, or closed. Open tickets are ranked high, medium, or low by urgency and age (up to 5 drafts).',
    defaultName: 'tickets.csv',
    fileAccept: '.csv,text/csv',
    placeholder: 'ticket_id,customer,message,received_at,status\nT-101,Amara,"I was charged twice and cannot access my download",2026-12-10,open\nT-102,Studio North,Can you send an invoice copy?,2026-12-16,open',
  },
  {
    id: 'prospect-brief-desk',
    title: 'Prospect Brief Desk',
    category: 'Sales',
    description: 'Turns prospect notes into facts, open questions, and an outreach angle.',
    inputLabel: 'Prospect CSV',
    inputHelp: 'Columns: prospect_id, company, contact, notes. Split notes on ;, |, or newlines. Prefix fragments with question:, angle:, or next step: (up to 5 drafts).',
    defaultName: 'prospects.csv',
    fileAccept: '.csv,text/csv',
    placeholder: 'prospect_id,company,contact,notes\nP-101,Studio North,Ada,Asked for a walkthrough; team of 6; open question: when do they need to decide?\nP-102,Blue Room,Sam,Next step: share the pricing page; budget not confirmed',
  },
]

const workflowMap = new Map(HOSTED_WORKFLOWS.map(workflow => [workflow.id, workflow]))

export function hostedWorkflow(agentId: string): HostedWorkflow | null {
  return workflowMap.get(agentId as HostedWorkflowId) ?? null
}

type ReportField = { key: string; label: string }

const reportFields: Record<HostedWorkflowId, ReportField[]> = {
  'follow-up-desk': [
    { key: 'today', label: 'Run date' },
    { key: 'due', label: 'Due invoices' },
    { key: 'totalStroops', label: 'Due total' },
    { key: 'paidCount', label: 'Paid skipped' },
    { key: 'futureCount', label: 'Future skipped' },
  ],
  'recap-desk': [
    { key: 'today', label: 'Run date' },
    { key: 'total', label: 'Items' },
    { key: 'decisions', label: 'Decisions' },
    { key: 'actions', label: 'Actions' },
    { key: 'openQuestions', label: 'Open questions' },
    { key: 'contexts', label: 'Context lines' },
  ],
  'support-reply-desk': [
    { key: 'today', label: 'Run date' },
    { key: 'total', label: 'Tickets' },
    { key: 'awaitingReply', label: 'Awaiting reply' },
    { key: 'high', label: 'High priority' },
    { key: 'medium', label: 'Medium priority' },
    { key: 'low', label: 'Low priority' },
    { key: 'waiting', label: 'Waiting skipped' },
    { key: 'closed', label: 'Closed skipped' },
  ],
  'prospect-brief-desk': [
    { key: 'today', label: 'Run date' },
    { key: 'total', label: 'Prospects' },
    { key: 'withQuestions', label: 'With questions' },
    { key: 'withExplicitAngle', label: 'With outreach angle' },
  ],
}

function formatReportValue(key: string, value: unknown): string {
  if (key === 'totalStroops') {
    try {
      const stroops = BigInt(String(value))
      if (stroops < 0n) return String(value)
      const whole = stroops / 10_000_000n
      const fraction = (stroops % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '')
      return `${fraction ? `${whole}.${fraction}` : `${whole}`} Pi`
    } catch {
      return String(value)
    }
  }
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return '—'
}

/** Formats the reported workflow counters in a stable order for a completed job. */
export function jobReportMetrics(agentId: string, report: Record<string, unknown> | null) {
  if (!report) return []
  const workflow = hostedWorkflow(agentId)
  const fields = workflow
    ? reportFields[workflow.id]
    : Object.keys(report).map(key => ({ key, label: key }))
  return fields.flatMap(({ key, label }) => {
    if (report[key] === undefined || report[key] === null) return []
    return [{ key, label, value: formatReportValue(key, report[key]) }]
  })
}
