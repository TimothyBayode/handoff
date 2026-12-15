import {
  fetchCommerceConfig,
  initializePi,
  readCsrfToken,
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

export type HireResult = { entitlement: { id: string; agent: string } }

const text = (value: unknown): value is string =>
  typeof value === 'string' && value !== ''

const isCatalogueAgent = (value: unknown): value is CatalogueAgent => {
  if (!value || typeof value !== 'object') return false
  const agent = value as Partial<CatalogueAgent>
  return (
    ['id', 'title', 'description', 'category', 'author', 'price'] as const
  ).every(key => text(agent[key]))
}

// The public marketplace still renders its samples when the account service is absent.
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

async function commerceRequest(
  path: string,
  { method = 'GET', body, csrf }: { method?: string; body?: unknown; csrf?: string } = {},
) {
  const response = await fetch(`/api/commerce${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(csrf ? { 'X-Handoff-CSRF': csrf } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw Object.assign(
      new Error(
        typeof payload?.error === 'string'
          ? payload.error
          : 'Handoff could not complete this request.',
      ),
      { code: typeof payload?.code === 'string' ? payload.code : undefined },
    )
  }
  return payload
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
