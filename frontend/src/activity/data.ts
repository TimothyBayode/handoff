import type { CatalogueAgent, Device } from '../commerce'
import { formatDateAndTime, formatPi, hireHref, type Hire } from '../hires/data.ts'

export const activityFilters = [
  'All',
  'Hires',
  'Agents',
  'Transactions',
  'Payments',
  'Wallet',
  'AI',
  'Security',
] as const

export type ActivityFilter = (typeof activityFilters)[number]
export type ActivityCategory = Exclude<ActivityFilter, 'All'>
export type ActivityPeriod = 'Today' | 'All time'

export type ActivityType =
  | 'Agent completed'
  | 'Transaction confirmed'
  | 'Agent hired'
  | 'AI interaction'
  | 'Wallet connected'
  | 'Agent started'
  | 'Payment sent'
  | 'Payment pending'
  | 'Permission changed'
  | 'Checkout opened'
  | 'Device paired'
  | 'Device revoked'

export type ActivityMeta = { label: string; value: string }

export type ActivityEvent = {
  id: string
  type: ActivityType
  category: ActivityCategory
  title: string
  description: string
  timestamp: string
  dateGroup: string
  time: string
  hireId?: string
  transactionHash?: string
  network?: string
  conversation?: string
  metadata: ActivityMeta[]
}

type ActivitySeed = Omit<ActivityEvent, 'timestamp' | 'dateGroup' | 'time'> & {
  timestamp: string | number
}

const timeFormat = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' })
const olderDayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

function localDayStart(value: Date) {
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate())
}

export function activityDateGroup(timestamp: number | string, now = Date.now()) {
  const day = 86_400_000
  const difference = Math.round(
    (localDayStart(new Date(now)) - localDayStart(new Date(timestamp))) / day,
  )
  if (difference === 0) return 'Today'
  if (difference === 1) return 'Yesterday'
  return olderDayFormat.format(new Date(timestamp))
}

function makeEvent(seed: ActivitySeed): ActivityEvent | null {
  const timestamp = new Date(seed.timestamp).getTime()
  if (!Number.isFinite(timestamp)) return null
  return {
    ...seed,
    timestamp: new Date(timestamp).toISOString(),
    dateGroup: activityDateGroup(timestamp),
    time: timeFormat.format(timestamp),
  }
}

export function shortHash(hash: string) {
  if (hash.length <= 12) return hash
  return `${hash.slice(0, 6)}…${hash.slice(-4)}`
}

export function buildActivityEvents(
  hires: Hire[],
  devices: Device[],
  catalogue: CatalogueAgent[],
): ActivityEvent[] {
  const events: ActivityEvent[] = []
  const agentTitles = new Map(catalogue.map(agent => [agent.id, agent.title]))
  const now = Date.now()
  const push = (seed: ActivitySeed) => {
    const event = makeEvent(seed)
    if (event) events.push(event)
  }

  for (const hire of hires) {
    const started = Date.parse(hire.startedAt)
    if (!Number.isFinite(started)) continue
    const baseMetadata: ActivityMeta[] = [
      { label: 'Agent', value: hire.agent },
      { label: 'Category', value: hire.category },
      { label: 'Hire ID', value: hire.id },
    ]

    if (hire.kind === 'access') {
      const expired = Boolean(hire.expiresAt && Date.parse(hire.expiresAt) <= now)
      const status = expired ? 'Expired' : 'Active'
      push({
        id: `hire-${hire.id}-hired`,
        type: 'Agent hired',
        category: 'Hires',
        title: `You hired ${hire.agent} for hosted bot access.`,
        description: hire.task,
        timestamp: hire.startedAt,
        hireId: hire.id,
        network: hire.network,
        metadata: [
          ...baseMetadata,
          { label: 'Status', value: status },
          { label: 'Started', value: formatDateAndTime(hire.startedAt) },
          ...(hire.expiresAt
            ? [{ label: 'Expires', value: formatDateAndTime(hire.expiresAt) }]
            : []),
        ],
      })
      push({
        id: `hire-${hire.id}-started`,
        type: 'Agent started',
        category: 'Agents',
        title: `${hire.agent} access started on ${hire.network}.`,
        description: hire.task,
        timestamp: hire.startedAt,
        hireId: hire.id,
        network: hire.network,
        metadata: [
          ...baseMetadata,
          { label: 'Status', value: status },
          { label: 'Access started', value: formatDateAndTime(hire.startedAt) },
          ...(hire.expiresAt
            ? [{ label: 'Access expires', value: formatDateAndTime(hire.expiresAt) }]
            : []),
        ],
      })
      if (expired && hire.expiresAt) {
        push({
          id: `hire-${hire.id}-ended`,
          type: 'Agent completed',
          category: 'Agents',
          title: `${hire.agent} access ended.`,
          description: hire.task,
          timestamp: hire.expiresAt,
          hireId: hire.id,
          network: hire.network,
          metadata: [
            ...baseMetadata,
            { label: 'Status', value: 'Expired' },
            { label: 'Access ended', value: formatDateAndTime(hire.expiresAt) },
          ],
        })
      }
      if (hire.txid || hire.completedAt) {
        const confirmedAt = hire.completedAt ?? hire.startedAt
        push({
          id: `hire-${hire.id}-transaction`,
          type: 'Transaction confirmed',
          category: 'Transactions',
          title: `Payment of ${formatPi(hire.amountStroops)} was confirmed on ${hire.network}.`,
          description: hire.txid ? shortHash(hire.txid) : (hire.memo || 'Confirmed Pi payment'),
          timestamp: confirmedAt,
          hireId: hire.id,
          ...(hire.txid ? { transactionHash: hire.txid } : {}),
          network: hire.network,
          metadata: [
            { label: 'Status', value: 'Confirmed' },
            { label: 'Amount', value: formatPi(hire.amountStroops) },
            { label: 'Network', value: hire.network },
            { label: 'Transaction hash', value: hire.txid ?? 'Not recorded' },
            { label: 'Confirmed', value: formatDateAndTime(confirmedAt) },
            { label: 'Agent', value: hire.agent },
            { label: 'Hire ID', value: hire.id },
          ],
        })
      }
      continue
    }

    const approved = hire.state === 'approved'
    push({
      id: `hire-${hire.id}-checkout`,
      type: 'Checkout opened',
      category: 'Hires',
      title: `You started a checkout for ${hire.agent}.`,
      description: hire.task,
      timestamp: hire.startedAt,
      hireId: hire.id,
      network: hire.network,
      metadata: [
        ...baseMetadata,
        { label: 'Status', value: hire.status },
        { label: 'Amount', value: formatPi(hire.amountStroops) },
        { label: 'Network', value: hire.network },
        { label: 'Checkout state', value: hire.state ?? hire.status },
        { label: 'Started', value: formatDateAndTime(hire.startedAt) },
        ...(hire.expiresAt
          ? [{ label: 'Expires', value: formatDateAndTime(hire.expiresAt) }]
          : []),
      ],
    })
    push({
      id: `hire-${hire.id}-payment`,
      type: approved ? 'Payment sent' : 'Payment pending',
      category: 'Payments',
      title: approved
        ? `Payment of ${formatPi(hire.amountStroops)} was sent for ${hire.agent}.`
        : `Payment of ${formatPi(hire.amountStroops)} is pending for ${hire.agent}.`,
      description: approved
        ? `${hire.network} · awaiting Pi confirmation`
        : `${hire.network} · ${hire.status}`,
      timestamp: hire.startedAt,
      hireId: hire.id,
      network: hire.network,
      metadata: [
        { label: 'Status', value: hire.status },
        { label: 'Amount', value: formatPi(hire.amountStroops) },
        { label: 'Network', value: hire.network },
        { label: 'Checkout state', value: hire.state ?? hire.status },
        { label: 'Agent', value: hire.agent },
        { label: 'Hire ID', value: hire.id },
      ],
    })
  }

  for (const device of devices) {
    const agentTitle = device.agent
      ? agentTitles.get(device.agent) ?? device.agent
      : null
    push({
      id: `device-${device.id}-paired`,
      type: 'Device paired',
      category: 'Security',
      title: `Device ${device.name} was paired${agentTitle ? ` for ${agentTitle}` : ''}.`,
      description: agentTitle
        ? `${agentTitle} · local Handoff workspace`
        : 'Local Handoff workspace',
      timestamp: device.created_at,
      metadata: [
        { label: 'Device', value: device.name },
        ...(device.agent
          ? [{ label: 'Agent', value: agentTitle ?? device.agent }]
          : []),
        { label: 'Status', value: device.revoked_at ? 'Revoked' : 'Active' },
        { label: 'Paired', value: formatDateAndTime(device.created_at) },
        { label: 'Last seen', value: formatDateAndTime(device.last_seen_at) },
        { label: 'Device ID', value: device.id },
      ],
    })
    if (device.revoked_at) {
      push({
        id: `device-${device.id}-revoked`,
        type: 'Device revoked',
        category: 'Security',
        title: `Device ${device.name} was revoked.`,
        description: agentTitle
          ? `${agentTitle} · local Handoff workspace`
          : 'Local Handoff workspace',
        timestamp: device.revoked_at,
        metadata: [
          { label: 'Device', value: device.name },
          ...(device.agent
            ? [{ label: 'Agent', value: agentTitle ?? device.agent }]
            : []),
          { label: 'Status', value: 'Revoked' },
          { label: 'Revoked', value: formatDateAndTime(device.revoked_at) },
          { label: 'Device ID', value: device.id },
        ],
      })
    }
  }

  return events.sort(
    (left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp),
  )
}

export function filterActivityEvents(
  events: ActivityEvent[],
  filter: ActivityFilter,
  period: ActivityPeriod,
  query: string,
) {
  const term = query.trim().toLowerCase()
  return events.filter(event => {
    const matchesFilter = filter === 'All' || event.category === filter
    const matchesQuery = term.length === 0 ||
      [event.type, event.title, event.description, event.category]
        .join(' ')
        .toLowerCase()
        .includes(term)
    const matchesPeriod = period === 'All time' || event.dateGroup === 'Today'
    return matchesFilter && matchesQuery && matchesPeriod
  })
}

export function activityCounts(events: ActivityEvent[]) {
  return {
    activities: events.length,
    hires: events.filter(event => event.category === 'Hires').length,
    transactions: events.filter(event =>
      event.category === 'Transactions' || event.category === 'Payments').length,
    ai: events.filter(event => event.category === 'AI').length,
  }
}

export const activityHref = (id: string) => `/activity/${encodeURIComponent(id)}/`

export function activityIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/activity\/([A-Za-z0-9_-]+)(?:\/(?:index\.html)?)?$/)
  if (!match) return null
  const id = decodeURIComponent(match[1])
  return id === 'index.html' || id === 'detail' ? null : id
}

export const isActivityDetailPath = (pathname: string) =>
  pathname === '/activity/detail/' || activityIdFromPath(pathname) !== null

export function explorerTxHref(hash: string, network?: string) {
  const environment = network?.toLowerCase().includes('testnet') ? 'testnet' : 'mainnet'
  return `https://blockexplorer.minepi.com/${environment}/transactions/${encodeURIComponent(hash)}`
}
