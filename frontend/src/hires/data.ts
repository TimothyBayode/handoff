import type { CatalogueAgent, PendingIntent, Purchases } from '../commerce'

export type HireStatus = 'Active' | 'Awaiting Payment' | 'Payment Pending'
export type HireKind = 'access' | 'payment'

export const hireFilters = ['All', 'Active', 'Pending'] as const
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

export function buildHires(purchases: Purchases, catalogueAgents: CatalogueAgent[]): Hire[] {
  const catalogue = new Map(catalogueAgents.map(agent => [agent.id, agent]))
  const access = purchases.entitlements.map((item): Hire => {
    const agent = agentMeta(item.agent, catalogue)
    const title = agent?.title ?? item.agent
    const amountStroops = item.amount_stroops ??
      (agent ? parsePi(agent.price) : null) ?? ''
    return {
      id: item.id,
      kind: 'access',
      agentId: item.agent,
      agent: title,
      category: agent?.category ?? 'Hosted bot',
      description: agent?.description ?? 'Hosted bot access record.',
      task: `${title} access`,
      status: 'Active',
      amountStroops,
      network: item.network,
      startedAt: new Date(item.starts_at).toISOString(),
      ...(item.completed_at ? { completedAt: new Date(item.completed_at).toISOString() } : {}),
      expiresAt: new Date(item.expires_at).toISOString(),
      ...(item.txid ? { txid: item.txid } : {}),
      ...(item.memo ? { memo: item.memo } : {}),
    }
  })
  const pending = purchases.pending.map((item): Hire => {
    const agent = agentMeta(item.agent, catalogue)
    const title = agent?.title ?? item.agent
    return {
      id: item.id,
      kind: 'payment',
      agentId: item.agent,
      agent: title,
      category: agent?.category ?? 'Hosted bot',
      description: agent?.description ?? 'Hosted bot checkout.',
      task: `${title} checkout`,
      status: pendingStatus(item),
      amountStroops: item.amount_stroops,
      network: item.network ?? 'Pi Network',
      startedAt: new Date(item.created_at).toISOString(),
      ...(item.expires_at ? { expiresAt: new Date(item.expires_at).toISOString() } : {}),
      ...(item.memo ? { memo: item.memo } : {}),
      state: item.state,
    }
  })
  return [...access, ...pending].sort((left, right) =>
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
  hire.kind === 'access' && hire.status === 'Active'

export function filterHires(hires: Hire[], filter: HireFilter, query: string) {
  const term = query.trim().toLowerCase()
  return hires.filter((hire) => {
    const matchesStatus =
      filter === 'All' ||
      (filter === 'Active' && hire.status === 'Active') ||
      (filter === 'Pending' && hire.status !== 'Active')
    if (!matchesStatus) return false
    const fields = [
      hire.agent, hire.task, hire.category, hire.status, hire.agentId,
      hire.txid ?? '', hire.network,
    ]
    return fields.some(value => value.toLowerCase().includes(term))
  })
}

export function summarizeHires(hires: Hire[]) {
  let spentStroops = 0n
  for (const hire of hires) {
    if (hire.kind !== 'access') continue
    try { spentStroops += BigInt(hire.amountStroops || '0') } catch { /* Ignore malformed records. */ }
  }
  return {
    total: hires.length,
    active: hires.filter(hire => hire.status === 'Active').length,
    pending: hires.filter(hire => hire.status !== 'Active').length,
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
