import { formatDateAndTime, formatPi, type Hire } from '../hires/data.ts'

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
  | 'Job credit added'
  | 'Transaction confirmed'
  | 'Hosted job started'
  | 'Hosted job completed'
  | 'Hosted job failed'
  | 'Drafts ready'
  | 'Drafts approved'
  | 'AI interaction'
  | 'Wallet connected'
  | 'Payment sent'
  | 'Payment pending'
  | 'Checkout opened'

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

export function buildActivityEvents(hires: Hire[]): ActivityEvent[] {
  const events: ActivityEvent[] = []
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
      { label: 'Record ID', value: hire.id },
    ]

    if (hire.kind === 'credit') {
      const available = Math.max(0, hire.remaining ?? (hire.status === 'Available' ? 1 : 0))
      const status = available > 0 ? 'Available' : 'Used'
      push({
        id: `hire-${hire.id}-credit`,
        type: 'Job credit added',
        category: 'Hires',
        title: `You bought a job credit for ${hire.agent}.`,
        description: `${available} job ${available === 1 ? 'credit' : 'credits'} ready for hosted work`,
        timestamp: hire.startedAt,
        hireId: hire.id,
        network: hire.network,
        metadata: [
          ...baseMetadata,
          { label: 'Credit status', value: status },
          { label: 'Credits', value: `${available} remaining of ${hire.total ?? 1} (${hire.used ?? 0} used)` },
          { label: 'Amount', value: formatPi(hire.amountStroops) },
          { label: 'Network', value: hire.network },
          { label: 'Purchased', value: formatDateAndTime(hire.startedAt) },
        ],
      })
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
            { label: 'Record ID', value: hire.id },
          ],
        })
      }
      continue
    }

    if (hire.kind === 'job') {
      const drafts = hire.draftCount ?? 0
      const approved = hire.approvedCount ?? 0
      const jobMetadata: ActivityMeta[] = [
        ...baseMetadata,
        { label: 'Input name', value: hire.task },
        { label: 'Job status', value: hire.status },
        { label: 'Drafts', value: `${drafts}` },
        { label: 'Approved drafts', value: `${approved}` },
      ]
      if (hire.expiresAt) {
        jobMetadata.push({ label: 'Expires', value: formatDateAndTime(hire.expiresAt) })
      }
      push({
        id: `hire-${hire.id}-job-start`,
        type: 'Hosted job started',
        category: 'Agents',
        title: `${hire.agent} started a hosted job.`,
        description: hire.task,
        timestamp: hire.startedAt,
        hireId: hire.id,
        metadata: [
          ...jobMetadata,
          { label: 'Started', value: formatDateAndTime(hire.startedAt) },
        ],
      })
      const finishedAt = hire.completedAt ?? hire.startedAt
      if (hire.status === 'Failed') {
        push({
          id: `hire-${hire.id}-job-failed`,
          type: 'Hosted job failed',
          category: 'Agents',
          title: `${hire.agent} could not complete a hosted job.`,
          description: hire.jobError
            ? `${hire.task} · ${hire.jobError}`
            : `${hire.task} · any reserved credit was refunded`,
          timestamp: finishedAt,
          hireId: hire.id,
          metadata: [
            ...jobMetadata,
            { label: 'Error code', value: hire.jobError ?? 'Not recorded' },
            { label: 'Finished', value: formatDateAndTime(finishedAt) },
          ],
        })
      } else if (hire.status === 'Completed') {
        push({
          id: `hire-${hire.id}-job-complete`,
          type: 'Hosted job completed',
          category: 'Agents',
          title: `${hire.agent} finished a hosted job.`,
          description: `${hire.task} · ${drafts} ${drafts === 1 ? 'draft' : 'drafts'} ready for review`,
          timestamp: finishedAt,
          hireId: hire.id,
          metadata: [
            ...jobMetadata,
            { label: 'Finished', value: formatDateAndTime(finishedAt) },
          ],
        })
        push({
          id: `hire-${hire.id}-drafts-ready`,
          type: 'Drafts ready',
          category: 'AI',
          title: `${drafts} ${drafts === 1 ? 'draft is' : 'drafts are'} ready to review from ${hire.agent}.`,
          description: hire.task,
          timestamp: finishedAt,
          hireId: hire.id,
          metadata: [
            ...baseMetadata,
            { label: 'Input name', value: hire.task },
            { label: 'Drafts', value: `${drafts}` },
            { label: 'Approved', value: `${approved}` },
            { label: 'Drafted', value: formatDateAndTime(finishedAt) },
          ],
        })
        if (approved > 0) {
          push({
            id: `hire-${hire.id}-drafts-approved`,
            type: 'Drafts approved',
            category: 'AI',
            title: `${approved} ${approved === 1 ? 'draft was' : 'drafts were'} approved for ${hire.agent}.`,
            description: `${hire.task} · approved text is ready to export`,
            timestamp: finishedAt,
            hireId: hire.id,
            metadata: [
              ...baseMetadata,
              { label: 'Input name', value: hire.task },
              { label: 'Approved drafts', value: `${approved}` },
              { label: 'Total drafts', value: `${drafts}` },
            ],
          })
        }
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
        { label: 'Record ID', value: hire.id },
      ],
    })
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
