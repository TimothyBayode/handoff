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

export type Entitlement = {
  id: string
  agent: string
  network: string
  starts_at: number
  expires_at: number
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
  entitlements: Entitlement[]
  pending: PendingIntent[]
}

export type Device = {
  id: string
  name: string
  agent?: string
  created_at: number
  last_seen_at: number
  revoked_at: number | null
}

export type HireResult = { entitlement: { id: string; agent: string } }

export const PURCHASES_EVENT = 'handoff:purchases'

/** Tells account views to reload purchases after a confirmed change. */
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

const numberValue = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function readEntitlement(value: unknown): Entitlement | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (!text(item.id) || !text(item.agent) || !text(item.network)) return null
  if (!numberValue(item.starts_at) || !numberValue(item.expires_at)) return null
  const readOptionalNumber = (input: unknown) =>
    numberValue(input) ? input : input === null || input === undefined ? null : undefined
  const completedAt = readOptionalNumber(item.completed_at)
  if (completedAt === undefined) return null
  const amountStroops = integerText(item.amount_stroops)
  return {
    id: item.id,
    agent: item.agent,
    network: item.network,
    starts_at: item.starts_at,
    expires_at: item.expires_at,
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

/** Returns null when the visitor has no hosted account session. */
export async function fetchPurchases(signal?: AbortSignal): Promise<Purchases | null> {
  try {
    const body = await commerceRequest('/purchases', { signal })
    const entitlements = Array.isArray(body?.entitlements)
      ? body.entitlements
        .map((item: unknown) => readEntitlement(item))
        .filter((item: Entitlement | null): item is Entitlement => item !== null)
      : []
    const pending = Array.isArray(body?.pending)
      ? body.pending
        .map((item: unknown) => readPendingIntent(item))
        .filter((item: PendingIntent | null): item is PendingIntent => item !== null)
      : []
    return { entitlements, pending }
  } catch (error) {
    const failure = error as { status?: number; code?: string }
    if (failure.status === 401 || failure.status === 404 || failure.code === 'SESSION_REQUIRED') {
      return null
    }
    throw error
  }
}

export async function fetchDevices(signal?: AbortSignal): Promise<Device[] | null> {
  try {
    const body = await commerceRequest('/devices', { signal })
    if (!Array.isArray(body?.devices)) return []
    return body.devices.flatMap((value: unknown) => {
      if (!value || typeof value !== 'object') return []
      const item = value as Record<string, unknown>
      if (!text(item.id) || !text(item.name)) return []
      if (!numberValue(item.created_at) || !numberValue(item.last_seen_at)) return []
      return [{
        id: item.id,
        name: item.name,
        ...(text(item.agent) ? { agent: item.agent } : {}),
        created_at: item.created_at,
        last_seen_at: item.last_seen_at,
        revoked_at: numberValue(item.revoked_at) ? item.revoked_at : null,
      }]
    })
  } catch (error) {
    const failure = error as { status?: number; code?: string }
    if (failure.status === 401 || failure.status === 404 || failure.code === 'SESSION_REQUIRED') {
      return null
    }
    throw error
  }
}

export type PairingCode = { code: string; expiresAt: number }

export async function createDevicePairing(agentId: string): Promise<PairingCode> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before pairing a device.')
  const body = await commerceRequest('/devices/pairing', {
    method: 'POST', body: { agent: agentId }, csrf,
  })
  if (!text(body?.code) || !numberValue(body?.expiresAt)) {
    throw new Error('Handoff could not create a pairing code. Try again.')
  }
  return { code: body.code, expiresAt: body.expiresAt }
}

export async function revokeDevice(deviceId: string): Promise<void> {
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before changing devices.')
  await commerceRequest(`/devices/${encodeURIComponent(deviceId)}/revoke`, {
    method: 'POST', body: {}, csrf,
  })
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

export async function hireAgent(
  agentId: string,
  onStatus?: (status: string) => void,
): Promise<HireResult> {
  const config = await fetchCommerceConfig()
  if (!config.authEnabled) throw new Error('Pi sign-in is not configured for this deployment.')
  if (!config.checkoutEnabled) throw new Error('Checkout is not available yet.')
  onStatus?.('Signing in with Pi...')
  await signInWithPi(config, {
    scopes: ['username', 'payments'],
    onIncompletePaymentFound: () => {
      throw new Error('Finish or cancel your pending Pi payment in Pi Browser first.')
    },
  })
  const csrf = readCsrfToken()
  if (!csrf) throw new Error('Reload and sign in again before hiring.')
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
            }).then(finish, fail)
          },
          onCancel: () => fail(new Error('Payment cancelled. No access was granted.')),
          onError: error => fail(error),
        },
      )
    } catch (error) {
      fail(error)
    }
  })
}
