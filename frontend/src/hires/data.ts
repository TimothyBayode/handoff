import type {
  CatalogueAgent,
  Credit,
  JobSummary,
  PendingIntent,
  Purchases,
} from '../commerce'

export type HireStatus =
  | 'Available'
  | 'Used'
  | 'Running'
  | 'Completed'
  | 'Failed'
  | 'Awaiting Payment'
  | 'Payment Pending'
export type HireKind = 'credit' | 'job' | 'payment'

export const hireFilters = ['All', 'Credits', 'Jobs', 'Pending'] as const
export type HireFilter = (typeof hireFilters)[number]

export type Hire = {
  id: string
  kind: HireKind
  agentId: string
  agent: string
  category: string
  description: string
  task: string
  status: HireStatus
  amountStroops: string
  network: string
  startedAt: string
  completedAt?: string
  expiresAt?: string
  txid?: string
  memo?: string
  state?: string
  total?: number
  used?: number
  remaining?: number
  draftCount?: number
  approvedCount?: number
  jobError?: string | null
}

const STROOPS = 10_000_000n

function parsePi(price: string): string | null {
  const match = price.match(/^(0|[1-9]\d{0,8})(?:\.(\d{1,7}))?$/)
  if (!match) return null
  const whole = BigInt(match[1]) * STROOPS
  const fraction = BigInt((match[2] ?? '').padEnd(7, '0'))
  const value = whole + fraction
  return value > 0n ? value.toString() : null
}

export function formatStroops(stroops: string | number | undefined): string {
  if (stroops === undefined || stroops === null || stroops === '') return '—'
  try {
    const value = BigInt(stroops)
    if (value < 0n) return '—'
    const whole = value / STROOPS
    const fraction = (value % STROOPS).toString().padStart(7, '0').replace(/0+$/, '')
    return fraction ? `${whole}.${fraction}` : `${whole}`
  } catch {
    return '—'
  }
}

export const formatPi = (stroops: string | number | undefined) => {
  const amount = formatStroops(stroops)
  return amount === '—' ? amount : `${amount} Pi`
}

const agentMeta = (agentId: string, catalogue: Map<string, CatalogueAgent>) =>
  catalogue.get(agentId) ?? null

function pendingStatus(intent: PendingIntent): HireStatus {
  return intent.state === 'approved' ? 'Payment Pending' : 'Awaiting Payment'
}

function jobStatus(state: JobSummary['state']): HireStatus {
  if (state === 'running') return 'Running'
  if (state === 'failed') return 'Failed'
  return 'Completed'
}

function creditRecord(item: Credit, catalogue: Map<string, CatalogueAgent>): Hire {
  const agent = agentMeta(item.agent, catalogue)
  const title = agent?.title ?? item.agent
  const amountStroops = item.amount_stroops ??
    (agent ? parsePi(agent.price) : null) ?? ''
  return {
    id: item.id,
    kind: 'credit',
    agentId: item.agent,
    agent: title,
    category: agent?.category ?? 'Hosted bot',
    description: agent?.description ?? 'Hosted job credit record.',
    task: `${title} job credit`,
    status: item.remaining > 0 ? 'Available' : 'Used',
    amountStroops,
    network: item.network,
    startedAt: new Date(item.created_at).toISOString(),
    ...(item.completed_at ? { completedAt: new Date(item.completed_at).toISOString() } : {}),
    ...(item.txid ? { txid: item.txid } : {}),
    ...(item.memo ? { memo: item.memo } : {}),
    total: item.total,
    used: item.used,
    remaining: item.remaining,
  }
}

function jobRecord(item: JobSummary, catalogue: Map<string, CatalogueAgent>): Hire {
  const agent = agentMeta(item.agent, catalogue)
  const title = agent?.title ?? item.agent
  return {
    id: item.id,
    kind: 'job',
    agentId: item.agent,
    agent: title,
    category: agent?.category ?? 'Hosted bot',
    description: agent?.description ?? 'Hosted job record.',
    task: item.name,
    status: jobStatus(item.state),
    amountStroops: '',
    network: '',
    startedAt: new Date(item.started_at).toISOString(),
    ...(item.finished_at ? { completedAt: new Date(item.finished_at).toISOString() } : {}),
    expiresAt: new Date(item.expires_at).toISOString(),
    state: item.state,
    draftCount: item.draft_count,
    approvedCount: item.approved_count,
    jobError: item.error_code,
  }
}

function pendingRecord(item: PendingIntent, catalogue: Map<string, CatalogueAgent>): Hire {
  const agent = agentMeta(item.agent, catalogue)
  const title = agent?.title ?? item.agent
  return {
    id: item.id,
    kind: 'payment',
    agentId: item.agent,
    agent: title,
    category: agent?.category ?? 'Hosted bot',
    description: agent?.description ?? 'Hosted job-credit checkout.',
    task: `${title} checkout`,
    status: pendingStatus(item),
    amountStroops: item.amount_stroops,
    network: item.network ?? 'Pi Network',
    startedAt: new Date(item.created_at).toISOString(),
    ...(item.expires_at ? { expiresAt: new Date(item.expires_at).toISOString() } : {}),
    ...(item.memo ? { memo: item.memo } : {}),
    state: item.state,
  }
}

export function buildHires(
  purchases: Purchases,
  jobs: JobSummary[],
  catalogueAgents: CatalogueAgent[],
): Hire[] {
  const catalogue = new Map(catalogueAgents.map(agent => [agent.id, agent]))
  const credits = purchases.credits.map(item => creditRecord(item, catalogue))
  const jobRecords = jobs.map(item => jobRecord(item, catalogue))
  const pending = purchases.pending.map(item => pendingRecord(item, catalogue))
  return [...credits, ...jobRecords, ...pending].sort((left, right) =>
    Date.parse(right.startedAt) - Date.parse(left.startedAt))
}

const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const dateAndTime = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
})
const relativeTime = new Intl.RelativeTimeFormat('en-US', { numeric: 'always' })

export const hireHref = (id: string) => `/hires/${encodeURIComponent(id)}/`
export const agentHref = (agent: string) => `/agents/?agent=${encodeURIComponent(agent)}`
export const formatDate = (value: string | number) => date.format(new Date(value))
export const formatDelivery = (milliseconds: number) =>
  milliseconds >= 1000 ? `${(milliseconds / 1000).toFixed(2)} s` : `${milliseconds} ms`
export const formatDateAndTime = (value: string | number) =>
  `${dateAndTime.format(new Date(value))} UTC`

export function hireIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/hires\/([A-Za-z0-9_-]+)(?:\/(?:index\.html)?)?$/)
  if (!match) return null
  const id = decodeURIComponent(match[1])
  return id === 'index.html' || id === 'detail' ? null : id
}

export const isHireDetailPath = (pathname: string) =>
  pathname === '/hires/detail/' || hireIdFromPath(pathname) !== null

export const isLiveHire = (hire: Hire) =>
  (hire.kind === 'credit' && hire.status === 'Available') ||
  (hire.kind === 'job' && hire.status === 'Running')

export const hireKindLabel = (hire: Hire) =>
  hire.kind === 'credit' ? 'Job credit' : hire.kind === 'job' ? 'Hosted job' : 'Checkout'

export function formatHireCost(hire: Hire) {
  if (hire.kind === 'job') return '1 credit'
  return formatPi(hire.amountStroops)
}

export function filterHires(hires: Hire[], filter: HireFilter, query: string) {
  const term = query.trim().toLowerCase()
  return hires.filter((hire) => {
    const matchesStatus =
      filter === 'All' ||
      (filter === 'Credits' && hire.kind === 'credit') ||
      (filter === 'Jobs' && hire.kind === 'job') ||
      (filter === 'Pending' && hire.kind === 'payment')
    if (!matchesStatus) return false
    const fields = [
      hire.agent, hire.task, hire.category, hire.status, hire.agentId,
      hire.txid ?? '', hire.network, hire.memo ?? '',
    ]
    return fields.some(value => value.toLowerCase().includes(term))
  })
}

export function summarizeHires(hires: Hire[]) {
  let spentStroops = 0n
  let credits = 0
  let ready = 0
  let jobs = 0
  let running = 0
  let completed = 0
  let failed = 0
  let pending = 0
  let draftCount = 0
  let approvedDrafts = 0
  for (const hire of hires) {
    if (hire.kind === 'credit') {
      credits += 1
      ready += Math.max(0, hire.remaining ?? (hire.status === 'Available' ? 1 : 0))
      try { spentStroops += BigInt(hire.amountStroops || '0') } catch { /* Ignore malformed records. */ }
    } else if (hire.kind === 'job') {
      jobs += 1
      if (hire.status === 'Running') running += 1
      else if (hire.status === 'Completed') completed += 1
      else if (hire.status === 'Failed') failed += 1
      draftCount += hire.draftCount ?? 0
      approvedDrafts += hire.approvedCount ?? 0
    } else {
      pending += 1
    }
  }
  return {
    total: hires.length,
    credits,
    ready,
    jobs,
    running,
    completed,
    failed,
    pending,
    draftCount,
    approvedDrafts,
    spentStroops: spentStroops.toString(),
  }
}

export function relativeStart(value: string) {
  const minutes = Math.round((Date.parse(value) - Date.now()) / 60_000)
  if (Math.abs(minutes) < 60) return relativeTime.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return relativeTime.format(hours, 'hour')
  return relativeTime.format(Math.round(hours / 24), 'day')
}
