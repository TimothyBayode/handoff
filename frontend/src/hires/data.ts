export type HireStatus =
  | 'Running' | 'Queued' | 'Pending' | 'Awaiting Payment' | 'Payment Confirmed'
  | 'Completed' | 'Failed' | 'Cancelled' | 'Expired'

export const hireFilters = ['All', 'Active', 'Completed', 'Pending', 'Failed', 'Cancelled'] as const
export type HireFilter = (typeof hireFilters)[number]

const profiles = {
  'Buyer Persona Builder': { successRate: 98, responseSeconds: 28, reputation: 4.39 },
  'Campaign Copy Studio': { successRate: 95, responseSeconds: 36, reputation: 4.36 },
  'Meeting Notes Assistant': { successRate: 97, responseSeconds: 24, reputation: 4.31 },
  'Customer Success Companion': { successRate: 96, responseSeconds: 32, reputation: 4.28 },
  'Video Script Generator': { successRate: 94, responseSeconds: 52, reputation: 4.39 },
  'Prospect Research by Sell': { successRate: 96, responseSeconds: 46, reputation: 4.30 },
  'Domain Idea Generator': { successRate: 99, responseSeconds: 18, reputation: 4.40 },
  'Sales Email Coach': { successRate: 93, responseSeconds: 40, reputation: 4.26 },
  'Build Your Brand DNA': { successRate: 97, responseSeconds: 31, reputation: 4.39 },
}

export type Hire = {
  id: string
  agent: keyof typeof profiles
  task: string
  category: string
  status: HireStatus
  costCents: number
  startedAt: string
  completedAt?: string
  step?: string
  progress?: number
  result?: string
  output?: string
  payment?: { hash: string; status: 'Confirmed' | 'Pending' }
}

export const previewTime = '2026-11-30T14:00:00Z'
export const previewNetwork = 'BNB Smart Chain Testnet'

function examplePayment(id: number, status: 'Confirmed' | 'Pending' = 'Confirmed') {
  return { hash: `0x${id.toString(16).padStart(64, '0')}`, status }
}

const previewRecords: Hire[] = [
  {
    id: 'winter-audience', agent: 'Buyer Persona Builder', category: 'Marketing',
    task: 'Build audience profiles for the winter campaign', status: 'Running', costCents: 1850,
    startedAt: '2026-11-30T13:54:00Z', step: 'Validating the audience segments', progress: 68,
    payment: examplePayment(1),
  },
  {
    id: 'launch-copy', agent: 'Campaign Copy Studio', category: 'Marketing',
    task: 'Draft landing page copy for the product launch', status: 'Queued', costCents: 1200,
    startedAt: '2026-11-30T13:48:00Z', step: 'Waiting for an execution slot',
    payment: examplePayment(2),
  },
  {
    id: 'meeting-recap', agent: 'Meeting Notes Assistant', category: 'Productivity',
    task: 'Extract decisions and action items from the kickoff', status: 'Payment Confirmed', costCents: 575,
    startedAt: '2026-11-30T13:41:00Z', step: 'Preparing the meeting transcript',
    payment: examplePayment(3),
  },
  {
    id: 'onboarding-review', agent: 'Customer Success Companion', category: 'Customer Service',
    task: 'Review onboarding feedback and suggest follow-ups', status: 'Pending', costCents: 900,
    startedAt: '2026-11-30T13:24:00Z', step: 'Waiting for the feedback file',
  },
  {
    id: 'demo-script', agent: 'Video Script Generator', category: 'Writing & Content',
    task: 'Write a two-minute script for the product demo', status: 'Awaiting Payment', costCents: 1450,
    startedAt: '2026-11-30T13:10:00Z', step: 'Waiting for payment confirmation',
    payment: examplePayment(5, 'Pending'),
  },
  {
    id: 'yieldmax-brief', agent: 'Prospect Research by Sell', category: 'Sales',
    task: 'Summarize the YieldMax research brief', status: 'Completed', costCents: 2240,
    startedAt: '2026-11-29T16:30:00Z', completedAt: '2026-11-29T16:34:12Z',
    result: 'The sample report is ready. It summarizes the brief, highlights unanswered questions, and lists follow-up items.',
    output: '1. Confirm the source dates in the supplied brief.\n2. Review open questions with the research team.\n3. Share the one-page summary at the next check-in.',
    payment: examplePayment(6),
  },
  {
    id: 'domain-shortlist', agent: 'Domain Idea Generator', category: 'Productivity',
    task: 'Shortlist domain names for the new workspace', status: 'Completed', costCents: 700,
    startedAt: '2026-11-28T10:15:00Z', completedAt: '2026-11-28T10:16:45Z',
    result: 'The sample shortlist contains five names grouped by tone and memorability.',
    output: 'The sample report groups ideas into descriptive, playful, and short names. Availability is an example only.',
    payment: examplePayment(7),
  },
  {
    id: 'outreach-review', agent: 'Sales Email Coach', category: 'Sales',
    task: 'Review the outbound email sequence', status: 'Failed', costCents: 625,
    startedAt: '2026-11-27T14:18:00Z', completedAt: '2026-11-27T14:19:08Z',
    result: 'The sample job failed because its source attachment could not be read.',
  },
  {
    id: 'brand-guidelines', agent: 'Build Your Brand DNA', category: 'Marketing',
    task: 'Generate a draft brand voice guide', status: 'Cancelled', costCents: 1350,
    startedAt: '2026-11-26T11:05:00Z',
  },
  {
    id: 'campaign-follow-up', agent: 'Campaign Copy Studio', category: 'Marketing',
    task: 'Draft the follow-up campaign email', status: 'Expired', costCents: 800,
    startedAt: '2026-11-25T09:30:00Z',
  },
]

export const previewHires = previewRecords.sort((left, right) =>
  Date.parse(right.startedAt) - Date.parse(left.startedAt),
)

const liveStatuses = new Set<HireStatus>([
  'Running', 'Queued', 'Pending', 'Awaiting Payment', 'Payment Confirmed',
])
const terminalStatuses = new Set<HireStatus>(['Completed', 'Failed', 'Cancelled'])
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const dateAndTime = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
})
const relativeTime = new Intl.RelativeTimeFormat('en-US', { numeric: 'always' })

export const hireHref = (id: string) => `/hires/${id}/`
export const agentHref = (agent: string) => `/agents/?agent=${encodeURIComponent(agent)}`
export const transactionHref = (hash: string) => `https://testnet.bscscan.com/tx/${hash}`
export const formatCost = (cents: number) => usd.format(cents / 100)
export const formatDate = (value: string) => date.format(new Date(value))
export const formatDateAndTime = (value: string) => `${dateAndTime.format(new Date(value))} UTC`
export const isLiveHire = (hire: Hire) => liveStatuses.has(hire.status)
export const agentPerformance = (agent: Hire['agent']) => profiles[agent]

export function findHireForPath(pathname: string) {
  const id = pathname.match(/^\/hires\/([a-z0-9-]+)(?:\/(?:index\.html)?)?$/)?.[1]
  return previewHires.find((hire) => hire.id === id)
}

export function filterHires(hires: Hire[], filter: HireFilter, query: string) {
  const term = query.trim().toLowerCase()
  return hires.filter((hire) => {
    let matchesStatus = filter === 'All' || hire.status === filter
    if (filter === 'Active') matchesStatus = hire.status === 'Running'
    if (filter === 'Pending') {
      matchesStatus = hire.status !== 'Running' && !terminalStatuses.has(hire.status)
    }
    return matchesStatus && [hire.agent, hire.task, hire.category, hire.status]
      .some((value) => value.toLowerCase().includes(term))
  })
}

export function summarizeHires(hires: Hire[]) {
  return {
    total: hires.length,
    live: hires.filter(isLiveHire).length,
    completed: hires.filter((hire) => hire.status === 'Completed').length,
    spentCents: hires.reduce((sum, hire) =>
      sum + (hire.payment?.status === 'Confirmed' ? hire.costCents : 0), 0),
  }
}

export function relativeStart(value: string) {
  const minutes = Math.round((Date.parse(value) - Date.parse(previewTime)) / 60_000)
  return relativeTime.format(minutes, 'minute')
}

export function executionTime(hire: Hire) {
  const end = hire.completedAt ?? (hire.status === 'Running' ? previewTime : undefined)
  if (!end) return '—'
  const seconds = Math.round((Date.parse(end) - Date.parse(hire.startedAt)) / 1000)
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}
