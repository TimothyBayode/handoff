import {
  fetchCommerceConfig,
  initializePi,
  readCsrfToken,
  readSessionToken,
  signInWithPi,
} from './pi-auth.ts'

export type CatalogueAgent = {
  id: string
  title: string
  description: string
  category: string
  author: string
  price: string
}

export type Credit = {
  id: string
  agent: string
  network: string
  total: number
  used: number
  remaining: number
  created_at: number
  amount_stroops?: string
  memo?: string
  txid?: string | null
  completed_at?: number | null
}

export type PendingIntent = {
  id: string
  payment_id: string | null
  state: string
  agent: string
  network?: string
  amount_stroops: string
  memo?: string
  created_at: number
  expires_at?: number
}

export type Purchases = {
  credits: Credit[]
  pending: PendingIntent[]
}

export type JobState = 'running' | 'completed' | 'failed'
export type DraftState = 'pending' | 'approved' | 'dismissed'

export type Job = {
  id: string
  agent: string
  name: string
  state: JobState
  report: Record<string, unknown> | null
  error_code: string | null
  created_at: number
  started_at: number
  finished_at: number | null
  expires_at: number
}

export type JobSummary = Job & {
  draft_count: number
  approved_count: number
}

export type Draft = {
  id: string
  job_id: string
  input_name: string
  item_id: string
  item_label: string
  source_row: number
  body: string
  meta: Record<string, unknown>
  state: DraftState
  created_at: number
}

export type JobResult = {
  job: Job
  drafts: Draft[]
  credit: Credit | null
  replayed: boolean
}

export type JobExport = {
  id: string
  url: string
  filename: string
}

export type QualityCheck = {
  id: string
  label: string
  passed: boolean
}

export type DeliverableQuality = {
  passed: number
  total: number
  checks: QualityCheck[]
}

export type SampleComparisonItem = {
  id: string
  title: string
  description: string
  category: string
  author: string
  price: string
  delivery_ms: number
  itemCount: number
  quality: DeliverableQuality
  content: string
}

export type SampleComparison = {
  id: string
  title: string
  today: string
  basis: string
  comparisons: SampleComparisonItem[]
}

export type HireResult = { credit: Credit }

export const PURCHASES_EVENT = 'handoff:purchases'

/** Tells account views to reload credits and jobs after a confirmed change. */
export function refreshPurchases() {
  globalThis.dispatchEvent?.(new Event(PURCHASES_EVENT))
}

const text = (value: unknown): value is string =>
  typeof value === 'string' && value !== ''

const integerText = (value: unknown): string | null => {
  if (text(value)) return value
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return String(value)
  }
  return null
}

const numberValue = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isCatalogueAgent = (value: unknown): value is CatalogueAgent => {
  if (!value || typeof value !== 'object') return false
  const agent = value as Partial<CatalogueAgent>
  return (
    ['id', 'title', 'description', 'category', 'author', 'price'] as const
  ).every(key => text(agent[key]))
}

export async function fetchCatalogue(signal?: AbortSignal): Promise<CatalogueAgent[]> {
  try {
    const response = await fetch('/api/commerce/agents', {
      signal, cache: 'no-store', headers: { Accept: 'application/json' },
    })
    // Read the body even on a failed status so the request always settles.
    const body = await response.json().catch(() => null)
    return response.ok && Array.isArray(body?.agents)
      ? body.agents.filter(isCatalogueAgent)
      : []
  } catch {
    return []
  }
}

function commerceError(message: string, code?: string, status?: number) {
  return Object.assign(new Error(message), { code, status })
}

async function commerceRequest(
  path: string,
  { method = 'GET', body, csrf, signal }: {
    method?: string
    body?: unknown
    csrf?: string
    signal?: AbortSignal
  } = {},
) {
  const token = readSessionToken()
  const response = await fetch(`/api/commerce${path}`, {
    method,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(csrf ? { 'X-Handoff-CSRF': csrf } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw commerceError(
      typeof payload?.error === 'string'
        ? payload.error
        : 'Handoff could not complete this request.',
      typeof payload?.code === 'string' ? payload.code : undefined,
      response.status,
    )
  }
  return payload
}

function readCredit(value: unknown): Credit | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!text(item.id) || !text(item.agent) || !text(item.network)) return null
  for (const key of ['total', 'used', 'remaining', 'created_at'] as const) {
    if (!numberValue(item[key]) || item[key] < 0) return null
  }
  const readOptionalNumber = (input: unknown) =>
    numberValue(input) ? input : input === null || input === undefined ? null : undefined
  const completedAt = readOptionalNumber(item.completed_at)
  if (completedAt === undefined) return null
  const amountStroops = integerText(item.amount_stroops)
  return {
    id: item.id,
    agent: item.agent,
    network: item.network,
    total: item.total as number,
    used: item.used as number,
    remaining: item.remaining as number,
    created_at: item.created_at as number,
    ...(amountStroops ? { amount_stroops: amountStroops } : {}),
    ...(text(item.memo) ? { memo: item.memo } : {}),
    ...(text(item.txid) ? { txid: item.txid } : { txid: null }),
    completed_at: completedAt,
  }
}

function readPendingIntent(value: unknown): PendingIntent | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!text(item.id) || !text(item.state) || !text(item.agent)) return null
  const amountStroops = integerText(item.amount_stroops)
  if (!amountStroops || !numberValue(item.created_at)) return null
  if (item.payment_id !== null && !text(item.payment_id)) return null
  return {
    id: item.id,
    payment_id: item.payment_id,
    state: item.state,
    agent: item.agent,
    ...(text(item.network) ? { network: item.network } : {}),
    amount_stroops: amountStroops,
    ...(text(item.memo) ? { memo: item.memo } : {}),
    created_at: item.created_at,
    ...(numberValue(item.expires_at) ? { expires_at: item.expires_at } : {}),
  }
}

const jobStates: JobState[] = ['running', 'completed', 'failed']
const draftStates: DraftState[] = ['pending', 'approved', 'dismissed']

function readJob(value: unknown): Job | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!text(item.id) || !text(item.agent) || !text(item.name)) return null
  if (!text(item.state) || !jobStates.includes(item.state as JobState)) return null
  if (!numberValue(item.created_at) || !numberValue(item.started_at) || !numberValue(item.expires_at)) return null
  if (item.finished_at !== null && !numberValue(item.finished_at)) return null
  if (item.error_code !== null && typeof item.error_code !== 'string') return null
  if (item.report !== null && (!item.report || typeof item.report !== 'object' || Array.isArray(item.report))) return null
  return {
    id: item.id,
    agent: item.agent,
    name: item.name,
    state: item.state as JobState,
    report: (item.report as Record<string, unknown> | null) ?? null,
    error_code: item.error_code || null,
    created_at: item.created_at,
    started_at: item.started_at,
    finished_at: item.finished_at ?? null,
    expires_at: item.expires_at,
  }
}

function readJobSummary(value: unknown): JobSummary | null {
  const job = readJob(value)
  if (!job) return null
  const item = value as Record<string, unknown>
  const draftCount = numberValue(item.draft_count) && item.draft_count >= 0 ? item.draft_count : 0
  const approvedCount = numberValue(item.approved_count) && item.approved_count >= 0 ? item.approved_count : 0
  return { ...job, draft_count: draftCount, approved_count: approvedCount }
}

function readDraft(value: unknown): Draft | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!text(item.id) || !text(item.job_id) || !text(item.body)) return null
  if (!text(item.state) || !draftStates.includes(item.state as DraftState)) return null
  if (!numberValue(item.source_row) || !numberValue(item.created_at)) return null
  for (const key of ['input_name', 'item_id', 'item_label'] as const) {
    if (typeof item[key] !== 'string') return null
  }
  const meta = item.meta && typeof item.meta === 'object' && !Array.isArray(item.meta)
    ? item.meta as Record<string, unknown>
    : {}
  return {
    id: item.id,
    job_id: item.job_id,
    input_name: item.input_name as string,
    item_id: item.item_id as string,
    item_label: item.item_label as string,
    source_row: item.source_row,
    body: item.body,
    meta,
    state: item.state as DraftState,
    created_at: item.created_at,
  }
}

function readJobResult(value: unknown): JobResult {
  const job = readJob(value && typeof value === 'object' ? (value as Record<string, unknown>).job : null)
  if (!job) throw new Error('Handoff did not return the hosted job. Refresh My Hires.')
  const payload = value as Record<string, unknown>
  const drafts = Array.isArray(payload.drafts)
    ? payload.drafts
      .map((item: unknown) => readDraft(item))
      .filter((item: Draft | null): item is Draft => item !== null)
    : []
  const credit = readCredit(payload.credit)
  return { job, drafts, credit, replayed: payload.replayed === true }
}

function readQuality(value: unknown): DeliverableQuality | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!numberValue(item.passed) || !numberValue(item.total)) return null
  if (!Array.isArray(item.checks)) return null
  const checks: QualityCheck[] = []
  for (const entry of item.checks) {
    if (!entry || typeof entry !== 'object') return null
    const check = entry as Record<string, unknown>
    if (!text(check.id) || !text(check.label) || typeof check.passed !== 'boolean') return null
    checks.push({ id: check.id, label: check.label, passed: check.passed })
  }
  return { passed: item.passed, total: item.total, checks }
}

function readSampleComparisonItem(value: unknown): SampleComparisonItem | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!text(item.id) || !text(item.title) || !text(item.description) || !text(item.category) ||
    !text(item.author) || !text(item.price) || !text(item.content)) return null
  if (!numberValue(item.delivery_ms) || item.delivery_ms < 0) return null
  if (!numberValue(item.itemCount) || item.itemCount < 0) return null
  const quality = readQuality(item.quality)
  if (!quality) return null
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    category: item.category,
    author: item.author,
    price: item.price,
    delivery_ms: item.delivery_ms,
    itemCount: item.itemCount,
    quality,
    content: item.content,
  }
}

export async function fetchSampleComparison(signal?: AbortSignal): Promise<SampleComparison | null> {
  try {
    const response = await fetch('/api/commerce/sample', {
      signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    const body = await response.json().catch(() => null)
    if (!response.ok || !body || typeof body !== 'object') return null
    const comparisons = Array.isArray(body.comparisons)
      ? body.comparisons
        .map((item: unknown) => readSampleComparisonItem(item))
        .filter((item: SampleComparisonItem | null): item is SampleComparisonItem => item !== null)
      : []
    if (!comparisons.length) return null
    return {
      id: text(body.id) ? body.id : '',
      title: text(body.title) ? body.title : 'Shared studio sample brief',
      today: text(body.today) ? body.today : '',
      basis: text(body.basis) ? body.basis : '',
      comparisons,
    }
  } catch {
    return null
  }
}

const sessionMissing = (error: unknown) => {
  const failure = error as { status?: number; code?: string }
  return failure.status === 401 || failure.status === 404 || failure.code === 'SESSION_REQUIRED'
}

/** Returns null when the visitor has no hosted account session. */
export async function fetchPurchases(signal?: AbortSignal): Promise<Purchases | null> {
  try {
    const body = await commerceRequest('/purchases', { signal })
    const credits = Array.isArray(body?.credits)
      ? body.credits
        .map((item: unknown) => readCredit(item))
        .filter((item: Credit | null): item is Credit => item !== null)
      : []
    const pending = Array.isArray(body?.pending)
      ? body.pending
        .map((item: unknown) => readPendingIntent(item))
        .filter((item: PendingIntent | null): item is PendingIntent => item !== null)
      : []
    return { credits, pending }
  } catch (error) {
    if (sessionMissing(error)) return null
    throw error
  }
}

/** Returns null when the visitor has no hosted account session. */
export async function fetchJobs(signal?: AbortSignal): Promise<JobSummary[] | null> {
  try {
    const body = await commerceRequest('/jobs', { signal })
    if (!Array.isArray(body?.jobs)) return []
    return body.jobs
      .map((item: unknown) => readJobSummary(item))
      .filter((item: JobSummary | null): item is JobSummary => item !== null)
  } catch (error) {
    if (sessionMissing(error)) return null
    throw error
  }
}

export async function fetchJob(jobId: string, signal?: AbortSignal): Promise<JobResult> {
  const body = await commerceRequest(`/jobs/${encodeURIComponent(jobId)}`, { signal })
  const job = readJob(body?.job)
  if (!job) throw new Error('Handoff did not return this hosted job.')
  const drafts = Array.isArray(body?.drafts)
    ? body.drafts
      .map((item: unknown) => readDraft(item))
      .filter((item: Draft | null): item is Draft => item !== null)
    : []
  return { job, drafts, credit: null, replayed: false }
}

export async function createJob(input: {
  agent: string
  name: string
  content: string
  idempotencyKey?: string
}): Promise<JobResult> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before running a hosted job.')
  const body = await commerceRequest('/jobs', {
    method: 'POST',
    body: {
      agent: input.agent,
      name: input.name,
      content: input.content,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    },
    csrf,
  })
  return readJobResult(body)
}

export async function reviewDraft(
  jobId: string,
  draftId: string,
  state: DraftState,
): Promise<Draft> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before reviewing drafts.')
  const body = await commerceRequest(
    `/jobs/${encodeURIComponent(jobId)}/drafts/${encodeURIComponent(draftId)}`,
    { method: 'PATCH', body: { state }, csrf },
  )
  const draft = readDraft(body?.draft)
  if (!draft) throw new Error('Handoff did not return the updated draft. Refresh this job.')
  return draft
}

export async function exportJob(jobId: string, draftIds: string[]): Promise<JobExport> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before exporting drafts.')
  const body = await commerceRequest(`/jobs/${encodeURIComponent(jobId)}/export`, {
    method: 'POST',
    body: { draftIds },
    csrf,
  })
  if (!text(body?.id) || !text(body?.url) || !text(body?.filename)) {
    throw new Error('Handoff did not return the export file. Try again.')
  }
  return { id: body.id, url: body.url, filename: body.filename }
}

export async function downloadJobExport(
  jobId: string,
  exportId: string,
): Promise<{ filename: string; content: string }> {
  const token = readSessionToken()
  const response = await fetch(
    `/api/commerce/jobs/${encodeURIComponent(jobId)}/exports/${encodeURIComponent(exportId)}`,
    {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'text/plain',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
  )
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw commerceError(
      typeof payload?.error === 'string'
        ? payload.error
        : 'Handoff could not download this export.',
      typeof payload?.code === 'string' ? payload.code : undefined,
      response.status,
    )
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const match = disposition.match(/filename="?([^";]+)"?/i)
  return {
    filename: match?.[1] || 'handoff-export.txt',
    content: await response.text(),
  }
}

/** Saves a text export through a temporary in-memory link. */
export function saveTextDownload(filename: string, content: string) {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

const jobErrorCopyByCode: Record<string, string> = {
  NO_JOB_CREDIT: 'No job credit is left for this bot. Buy another job to run it.',
  NO_DRAFTS: 'No items in this input qualify for a draft. No job credit was used.',
  AI_DISABLED: 'Hosted AI is not configured for this deployment.',
  MODEL_UNAVAILABLE: 'The hosted AI provider did not respond. Your job credit was refunded.',
  MODEL_OUTPUT_INVALID: 'The hosted AI provider returned invalid output. Your job credit was refunded.',
  AI_FAILED: 'Hosted AI drafting failed. No credit was used.',
  APPROVAL_REQUIRED: 'Approve each draft before exporting it.',
  JOB_CHANGED: 'This job changed while it was running. Refresh the job and review its current drafts.',
  BAD_REVIEW: 'Choose Approve or Dismiss for this draft.',
  DRAFT_DENIED: 'This draft does not belong to this hosted job. Refresh the job.',
  BAD_IDEMPOTENCY: 'This job request could not be matched to a previous attempt. Reload and try again.',
  DUPLICATE_INVOICE: 'This invoice register repeats an invoice ID. Remove the duplicate row and try again.',
  DUPLICATE_TICKET: 'This support import repeats a ticket ID. Remove the duplicate row and try again.',
  DUPLICATE_PROSPECT: 'This prospect import repeats a prospect ID. Remove the duplicate row and try again.',
  JOB_NOT_FOUND: 'This hosted job was not found. Refresh My Hires.',
  DRAFT_NOT_FOUND: 'This draft was not found. Refresh this job.',
  EXPORT_NOT_FOUND: 'This export has expired or was not found. Create a fresh export.',
  BAD_SELECTION: 'Choose at least one approved draft to export.',
  TOO_LARGE: 'Choose a file up to 256 KB.',
  BAD_CSV: 'This CSV could not be read. Check the header, columns, and row values.',
  BAD_NOTES: 'These notes could not be read. Check the format and try again.',
  BAD_INPUT: 'This input is not valid for the selected bot.',
  BAD_NAME: 'Use a short input name of 120 characters or fewer.',
  BAD_AGENT: 'Choose a valid hosted bot.',
  AGENT_NOT_FOUND: 'This hosted bot is not available right now.',
  SESSION_REQUIRED: 'Sign in with Pi to continue.',
}

export function jobErrorCopy(error: unknown, fallback = 'Handoff could not complete this job. Try again.'): string {
  const failure = error as { code?: string; message?: string } | null
  if (failure?.code && jobErrorCopyByCode[failure.code]) return jobErrorCopyByCode[failure.code]
  if (typeof failure?.message === 'string' && failure.message.trim()) return failure.message
  return fallback
}

export type AskGridResult = {
  id: string
  answer: string
  recommendations: CatalogueAgent[]
  suggestedAction?: string
}

export async function askGrid(
  message: string,
  previousMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  signal?: AbortSignal,
): Promise<AskGridResult> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before asking Grid.')
  const body = await commerceRequest('/ask', {
    method: 'POST',
    body: { message, previousMessages },
    csrf,
    signal,
  })
  if (!text(body?.answer)) {
    throw new Error('Grid did not return an answer. Try again.')
  }
  const recommendations = Array.isArray(body.recommendations)
    ? body.recommendations.filter(isCatalogueAgent)
    : []
  return {
    id: text(body.id) ? body.id : '',
    answer: body.answer,
    recommendations,
    ...(text(body.suggestedAction) ? { suggestedAction: body.suggestedAction } : {}),
  }
}

export async function recoverPayment(paymentId: string): Promise<HireResult> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before recovering a payment.')
  const body = await commerceRequest(`/payments/${encodeURIComponent(paymentId)}/recover`, {
    method: 'POST',
    body: {},
    csrf,
  })
  const credit = readCredit(body?.credit)
  if (!credit) {
    throw new Error('Handoff did not return the recovered job credit. Check My Hires shortly.')
  }
  refreshPurchases()
  return { credit }
}

export async function hireAgent(
  agentId: string,
  onStatus?: (status: string) => void,
): Promise<HireResult> {
  const config = await fetchCommerceConfig()
  if (!config.authEnabled) throw new Error('Pi sign-in is not configured for this deployment.')
  if (!config.checkoutEnabled) throw new Error('Checkout is not available yet.')
  if (!config.databaseReady) throw new Error('Handoff cannot reach its account database right now.')
  // An incomplete Pi payment from this user can still be reconciled into its credit.
  let incompletePayment: Record<string, unknown> | null = null
  onStatus?.('Signing in with Pi...')
  await signInWithPi(config, {
    scopes: ['username', 'payments'],
    onIncompletePaymentFound: (payment) => {
      incompletePayment = payment && typeof payment === 'object'
        ? payment as Record<string, unknown>
        : null
    },
  })
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before hiring.')
  if (incompletePayment) {
    const id = (incompletePayment as { identifier?: unknown }).identifier
    if (typeof id === 'string' && id) {
      onStatus?.('Checking your unfinished Pi payment...')
      return recoverPayment(id)
    }
    throw new Error('Finish or cancel your pending Pi payment in Pi Browser first.')
  }
  const intent = await commerceRequest('/intents', { method: 'POST', body: { agent: agentId }, csrf })
  const pi = await initializePi(config)
  return await new Promise<HireResult>((resolve, reject) => {
    let settled = false
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      reject(error instanceof Error ? error : new Error(
        'The Pi payment did not finish.',
      ))
    }
    const finish = (value: HireResult) => {
      if (settled) return
      settled = true
      refreshPurchases()
      resolve(value)
    }
    try {
      pi.createPayment(
        { amount: intent.amount, memo: intent.memo, metadata: intent.metadata },
        {
          onReadyForServerApproval: paymentId => {
            onStatus?.('Approving the payment...')
            commerceRequest(`/payments/${paymentId}/approve`, {
              method: 'POST', body: {}, csrf,
            }).catch(fail)
          },
          onReadyForServerCompletion: (paymentId, txid) => {
            onStatus?.('Confirming the payment...')
            commerceRequest(`/payments/${paymentId}/complete`, {
              method: 'POST', body: { txid }, csrf,
            }).then((body) => {
              const credit = readCredit(body?.credit)
              if (!credit) {
                fail(new Error('Handoff did not return the new job credit. Check My Hires before trying again.'))
                return
              }
              finish({ credit })
            }, fail)
          },
          onCancel: () => fail(new Error('Payment cancelled. No job credit was added.')),
          onError: error => fail(error),
        },
      )
    } catch (error) {
      fail(error)
    }
  })
}
