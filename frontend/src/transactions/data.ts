import { formatStroops, type Hire } from '../hires/data.ts'

export const transactionFilters = [
  'All',
  'Payments',
  'Hires',
  'Earnings',
  'Contract Interactions',
  'Failed',
  'Pending',
] as const

export type TransactionFilter = (typeof transactionFilters)[number]

export const transactionPeriods = [
  'All time',
  '1D',
  '7D',
  '1W',
  '4W',
  '1M',
  '3M',
  'Custom',
] as const

export type TransactionPeriod = (typeof transactionPeriods)[number]

export type TransactionType =
  | 'Agent Hire'
  | 'Payment'
  | 'Agent Earnings'
  | 'Contract Interaction'

export type TransactionStatus =
  | 'Confirmed'
  | 'Pending'
  | 'Awaiting Signature'
  | 'Submitted'
  | 'Failed'
  | 'Rejected'

export type TransactionDateRange = { start: string; end: string }

export type Transaction = {
  id: string
  type: TransactionType
  agentId: string
  agent: string
  description: string
  amountStroops: string
  asset: string
  network: string
  status: TransactionStatus
  timestamp: string
  submittedAt: string
  confirmedAt?: string
  txid?: string
  linkedHireId?: string
  memo?: string
  failureReason?: string
  from?: string
  to?: string
  block?: string
  gasFee?: string
}

export const ALL_NETWORKS = 'All networks'
export const ALL_ASSETS = 'All assets'
export const MAX_CUSTOM_RANGE_DAYS = 155
const DAY = 86_400_000

const filterTypes: Partial<Record<TransactionFilter, TransactionType>> = {
  Payments: 'Payment',
  Hires: 'Agent Hire',
  Earnings: 'Agent Earnings',
  'Contract Interactions': 'Contract Interaction',
}

const pendingStatuses: TransactionStatus[] = ['Pending', 'Awaiting Signature', 'Submitted']
const failedStatuses: TransactionStatus[] = ['Failed', 'Rejected']

function signedStroops(value: string | number | undefined, direction: 1 | -1) {
  try {
    const amount = BigInt(value || '0')
    const absolute = amount < 0n ? -amount : amount
    return (absolute * BigInt(direction)).toString()
  } catch {
    return '0'
  }
}

function paymentStatus(state: string | undefined): TransactionStatus {
  const value = (state ?? '').toLowerCase()
  if (value.includes('reject')) return 'Rejected'
  if (value.includes('fail')) return 'Failed'
  if (value.includes('submit')) return 'Submitted'
  if (value === 'approved' || value.includes('sign')) return 'Awaiting Signature'
  return 'Pending'
}

export function isPendingTransactionStatus(status: TransactionStatus) {
  return pendingStatuses.includes(status)
}

export function buildTransactions(hires: Hire[]): Transaction[] {
  const transactions: Transaction[] = []

  for (const hire of hires) {
    if (!Number.isFinite(Date.parse(hire.startedAt))) continue
    const common = {
      agentId: hire.agentId,
      agent: hire.agent,
      amountStroops: signedStroops(hire.amountStroops, -1),
      asset: 'Pi',
      network: hire.network,
      submittedAt: hire.startedAt,
      linkedHireId: hire.id,
      ...(hire.memo ? { memo: hire.memo } : {}),
    }

    if (hire.kind === 'credit') {
      const completedAt = hire.completedAt && Number.isFinite(Date.parse(hire.completedAt))
        ? hire.completedAt
        : undefined
      transactions.push({
        ...common,
        id: `transaction-${hire.id}`,
        type: 'Agent Hire',
        description: hire.memo || `${hire.agent} · 1 job credit`,
        status: 'Confirmed',
        timestamp: completedAt ?? hire.startedAt,
        ...(completedAt || hire.txid ? { confirmedAt: completedAt ?? hire.startedAt } : {}),
        ...(hire.txid ? { txid: hire.txid } : {}),
      })
      continue
    }

    if (hire.kind === 'job') continue

    transactions.push({
      ...common,
      id: `transaction-${hire.id}`,
      type: 'Payment',
      description: hire.memo || `Pi payment for ${hire.agent} job credit`,
      status: paymentStatus(hire.state),
      timestamp: hire.startedAt,
    })
  }

  return transactions.sort(
    (left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp),
  )
}

export type TransactionAmountDirection = 'credit' | 'debit' | 'zero'

export function transactionAmountDirection(amountStroops: string): TransactionAmountDirection {
  try {
    const amount = BigInt(amountStroops || '0')
    if (amount > 0n) return 'credit'
    if (amount < 0n) return 'debit'
    return 'zero'
  } catch {
    return 'zero'
  }
}

export function formatTransactionAmount(amountStroops: string) {
  try {
    const amount = BigInt(amountStroops || '0')
    if (amount === 0n) return '—'
    const absolute = amount < 0n ? -amount : amount
    const formatted = formatStroops(absolute.toString())
    return `${amount < 0n ? '-' : '+'}${formatted === '—' ? '0' : formatted}`
  } catch {
    return '—'
  }
}

export function formatTransactionAmountValue(amountStroops: string) {
  try {
    const amount = BigInt(amountStroops || '0')
    if (amount === 0n) return '0'
    const absolute = amount < 0n ? -amount : amount
    const formatted = formatStroops(absolute.toString())
    return `${amount < 0n ? '-' : ''}${formatted === '—' ? '0' : formatted}`
  } catch {
    return '0'
  }
}

export function transactionSummary(transactions: Transaction[]) {
  let totalVolume = 0n
  let totalSpent = 0n
  let pending = 0n

  for (const transaction of transactions) {
    let amount = 0n
    try {
      amount = BigInt(transaction.amountStroops || '0')
    } catch {
      amount = 0n
    }
    const absolute = amount < 0n ? -amount : amount
    totalVolume += absolute
    if (amount < 0n) totalSpent += absolute
    if (isPendingTransactionStatus(transaction.status)) pending += absolute
  }

  return {
    totalVolumeStroops: totalVolume.toString(),
    totalSpentStroops: totalSpent.toString(),
    pendingStroops: pending.toString(),
    count: transactions.length,
  }
}

export function dateKeyFromDate(date: Date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function dateFromKey(key: string | null | undefined): Date | null {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

export function customRangeError(range: TransactionDateRange | null | undefined) {
  if (!range?.start || !range?.end) return 'Choose both a start and an end date.'
  const start = dateFromKey(range.start)
  const end = dateFromKey(range.end)
  if (!start || !end) return 'Choose valid start and end dates.'
  const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
  const days = Math.round((endDay - startDay) / DAY)
  if (days < 0) return 'The end date must be on or after the start date.'
  if (days > MAX_CUSTOM_RANGE_DAYS) {
    return `Choose a range of ${MAX_CUSTOM_RANGE_DAYS} days or less.`
  }
  return ''
}

export const customRangeValid = (range: TransactionDateRange | null | undefined) =>
  customRangeError(range) === ''

const periodDays: Partial<Record<TransactionPeriod, number>> = {
  '1D': 1,
  '7D': 7,
  '1W': 7,
  '4W': 28,
  '1M': 30,
  '3M': 90,
}

function matchesPeriod(
  transaction: Transaction,
  period: TransactionPeriod,
  range: TransactionDateRange | null,
  now: number,
) {
  if (period === 'All time') return true
  const timestamp = Date.parse(transaction.timestamp)
  if (!Number.isFinite(timestamp)) return false
  if (period === 'Custom') {
    if (!customRangeValid(range)) return false
    const start = dateFromKey(range?.start)
    const end = dateFromKey(range?.end)
    if (!start || !end) return false
    const from = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime()
    const to = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1).getTime()
    return timestamp >= from && timestamp < to
  }
  const days = periodDays[period]
  if (!days) return true
  return timestamp >= now - days * DAY
}

export type TransactionFilterOptions = {
  filter?: TransactionFilter
  network?: string
  asset?: string
  period?: TransactionPeriod
  range?: TransactionDateRange | null
  query?: string
  now?: number
}

export function filterTransactions(
  transactions: Transaction[],
  {
    filter = 'All',
    network = ALL_NETWORKS,
    asset = ALL_ASSETS,
    period = 'All time',
    range = null,
    query = '',
    now = Date.now(),
  }: TransactionFilterOptions = {},
) {
  const term = query.trim().toLowerCase()
  return transactions.filter(transaction => {
    const matchesType = filter === 'All'
      ? true
      : filter === 'Failed'
        ? failedStatuses.includes(transaction.status)
        : filter === 'Pending'
          ? pendingStatuses.includes(transaction.status)
          : filterTypes[filter] === transaction.type
    if (!matchesType) return false
    if (network !== ALL_NETWORKS && transaction.network !== network) return false
    if (asset !== ALL_ASSETS && transaction.asset !== asset) return false
    if (!matchesPeriod(transaction, period, range, now)) return false
    if (!term) return true
    return [
      transaction.type,
      transaction.agent,
      transaction.description,
      transaction.status,
      transaction.network,
      transaction.txid ?? '',
    ].join(' ').toLowerCase().includes(term)
  })
}

export function shortTransactionHash(hash: string) {
  if (hash.length <= 14) return hash
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`
}

export const transactionHref = (id: string) => `/transactions/${encodeURIComponent(id)}/`

export function transactionIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/transactions\/([A-Za-z0-9_-]+)(?:\/(?:index\.html)?)?$/)
  if (!match) return null
  const id = decodeURIComponent(match[1])
  return id === 'index.html' || id === 'detail' ? null : id
}

export const isTransactionDetailPath = (pathname: string) =>
  pathname === '/transactions/detail/' || transactionIdFromPath(pathname) !== null

export function transactionExplorerHref(hash: string, network?: string) {
  const environment = network?.toLowerCase().includes('testnet') ? 'testnet' : 'mainnet'
  return `https://blockexplorer.minepi.com/${environment}/transactions/${encodeURIComponent(hash)}`
}
