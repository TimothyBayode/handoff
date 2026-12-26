export type WorkspaceAgentId =
  | 'follow-up-desk'
  | 'recap-desk'
  | 'support-reply-desk'
  | 'prospect-brief-desk'

export type WorkspaceAgent = {
  id: WorkspaceAgentId
  title: string
  category: string
  description: string
  inputLabel: string
  inputHelp: string
  defaultName: string
  placeholder: string
  tools: {
    read: string
    draft: string
    export: string
    all: string[]
  }
}

export const WORKSPACE_AGENTS: WorkspaceAgent[] = [
  {
    id: 'follow-up-desk',
    title: 'Follow-up Desk',
    category: 'Productivity',
    description: 'Turns overdue unpaid invoices into source-linked reminders.',
    inputLabel: 'Invoice CSV',
    inputHelp: 'Columns: invoice_id, customer, amount_pi, due_date, status. Dates use YYYY-MM-DD; status is unpaid, paid, or void.',
    defaultName: 'invoices.csv',
    placeholder: 'invoice_id,customer,amount_pi,due_date,status\nINV-101,Studio North,12.5,2026-11-20,unpaid\nINV-102,Amara,8,2026-11-28,paid',
    tools: {
      read: 'read_invoices',
      draft: 'draft_reminders',
      export: 'export_drafts',
      all: ['read_invoices', 'draft_reminders', 'export_drafts'],
    },
  },
  {
    id: 'recap-desk',
    title: 'Recap Desk',
    category: 'Writing & Content',
    description: 'Turns meeting notes into decisions, actions, and open questions.',
    inputLabel: 'Meeting notes',
    inputHelp: 'Plain text or Markdown. Lines starting with Decision:, Action:, or Question: (or ending in ?) become items.',
    defaultName: 'meeting-notes.md',
    placeholder: 'Meeting: Weekly studio sync\nDate: 2026-12-17\n\nDecision: Launch the new pricing page next Thursday\nAction: Draft the migration note @Ada due 2026-12-20\nQuestion: Which listings need new screenshots?',
    tools: {
      read: 'read_notes',
      draft: 'draft_recap',
      export: 'export_recap',
      all: ['read_notes', 'draft_recap', 'export_recap'],
    },
  },
  {
    id: 'support-reply-desk',
    title: 'Support Reply Desk',
    category: 'Customer Service',
    description: 'Ranks open tickets and drafts source-linked replies for review.',
    inputLabel: 'Support ticket CSV',
    inputHelp: 'Columns: ticket_id, customer, message, received_at, status. Status is open, waiting, or closed.',
    defaultName: 'tickets.csv',
    placeholder: 'ticket_id,customer,message,received_at,status\nT-101,Amara,"I was charged twice and cannot access my download",2026-12-10,open\nT-102,Studio North,Can you send an invoice copy?,2026-12-16,open',
    tools: {
      read: 'read_tickets',
      draft: 'draft_replies',
      export: 'export_replies',
      all: ['read_tickets', 'draft_replies', 'export_replies'],
    },
  },
  {
    id: 'prospect-brief-desk',
    title: 'Prospect Brief Desk',
    category: 'Sales',
    description: 'Turns prospect notes into facts, open questions, and an outreach angle.',
    inputLabel: 'Prospect CSV',
    inputHelp: 'Columns: prospect_id, company, contact, notes. Prefix fragments with question:, angle:, or next step:.',
    defaultName: 'prospects.csv',
    placeholder: 'prospect_id,company,contact,notes\nP-101,Studio North,Ada,Asked for a walkthrough; team of 6; open question: when do they need to decide?\nP-102,Blue Room,Sam,Next step: share the pricing page; budget not confirmed',
    tools: {
      read: 'read_prospects',
      draft: 'draft_briefs',
      export: 'export_briefs',
      all: ['read_prospects', 'draft_briefs', 'export_briefs'],
    },
  },
]

export type WorkspaceModel = {
  configured: boolean
  name: string | null
}

export type ModelHealth = WorkspaceModel & {
  available: boolean
}

export type ActivationStatus = {
  configured: boolean
  active: boolean
  expiresAt?: number
  deviceId?: string
  agent?: string
  offline?: boolean
  expired?: boolean
  revoked?: boolean
}

export type WorkspaceImport = {
  id: string
  name: string
  agent: string
  digest: string
  created_at: number
}

export type WorkspaceCreatedImport = {
  id: string
  name: string
  agent: string
  count: number
  digest: string
}

export type WorkspaceGrantInput = {
  id: string
  name: string
  digest: string
  agent?: string
}

export type WorkspaceGrantState = 'active' | 'revoked' | 'expired'

export type WorkspaceGrant = {
  id: string
  agent: string
  version: string
  inputs: WorkspaceGrantInput[]
  tools: string[]
  expires_at: number
  revoked_at: number | null
  max_runs: number
  max_drafts: number
  used_runs: number
  created_at: number
  state: WorkspaceGrantState
}

export type WorkspaceDraftState = 'pending' | 'approved' | 'dismissed'

export type WorkspaceRun = {
  id: string
  grant_id: string
  mode: 'template' | 'local-model'
  state: string
  report: Record<string, unknown> | null
  error_code: string | null
  started_at: number
  finished_at: number | null
}

export type WorkspaceDraft = {
  id: string
  run_id: string
  input_id: string
  invoice_id: string
  customer: string
  source_row: number
  body: string
  digest: string
  approved_digest: string | null
  state: WorkspaceDraftState
  meta: Record<string, unknown>
  grant_id: string
  mode: 'template' | 'local-model'
  agent: string
}

export type WorkspaceEvent = {
  seq: number
  type: string
  grant_id: string | null
  run_id: string | null
  detail: Record<string, unknown>
  created_at: number
}

export type WorkspaceSnapshot = {
  imports: WorkspaceImport[]
  grants: WorkspaceGrant[]
  runs: WorkspaceRun[]
  drafts: WorkspaceDraft[]
  events: WorkspaceEvent[]
}

export type WorkspaceState = WorkspaceSnapshot & {
  activation: ActivationStatus
}

export type WorkspaceBootstrap = WorkspaceState & {
  csrf: string
  mode: string
  model: WorkspaceModel
}

export type WorkspaceRunResult = {
  runId: string
  report: Record<string, unknown>
}

export type WorkspaceExport = {
  id: string
  url: string
}

let csrfToken = ''

type RequestOptions = {
  method?: string
  body?: unknown
  signal?: AbortSignal
}

export class WorkspaceApiError extends Error {
  code?: string

  constructor(message: string, code?: string) {
    super(message)
    this.name = 'WorkspaceApiError'
    this.code = code
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: string | undefined
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  if (!['GET', 'HEAD'].includes(method)) {
    if (!csrfToken) throw new WorkspaceApiError('Reload the local workspace before continuing.', 'CSRF_REQUIRED')
    headers['X-Handoff-CSRF'] = csrfToken
  }
  let response: Response
  try {
    response = await fetch(path, {
      method,
      body,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: options.signal,
    })
  } catch {
    throw new WorkspaceApiError('The local workspace did not respond. Start Handoff on this computer and try again.', 'WORKSPACE_UNAVAILABLE')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload && typeof payload.error === 'string'
      ? payload.error
      : 'The local workspace could not complete this request.'
    const code = payload && typeof payload.code === 'string' ? payload.code : undefined
    throw new WorkspaceApiError(message, code)
  }
  return payload as T
}

export async function bootstrapWorkspace(signal?: AbortSignal): Promise<WorkspaceBootstrap> {
  const payload = await request<WorkspaceBootstrap>('/api/bootstrap', { signal })
  if (typeof payload.csrf !== 'string' || !payload.csrf) {
    throw new WorkspaceApiError('The local workspace did not open a session.', 'SESSION_MISSING')
  }
  csrfToken = payload.csrf
  return payload
}

export function fetchWorkspace(signal?: AbortSignal): Promise<WorkspaceState> {
  return request<WorkspaceState>('/api/workspace', { signal })
}

export function fetchModelHealth(signal?: AbortSignal): Promise<ModelHealth> {
  return request<ModelHealth>('/api/model', { signal })
}

export function createImport(
  agent: string,
  name: string,
  content: string,
): Promise<WorkspaceCreatedImport> {
  return request<WorkspaceCreatedImport>('/api/imports', {
    method: 'POST',
    body: { agent, name, content },
  })
}

export function createGrant(input: {
  inputIds: string[]
  tools: string[]
  days: number
  maxRuns: number
  maxDrafts: number
}): Promise<WorkspaceGrant> {
  return request<WorkspaceGrant>('/api/grants', {
    method: 'POST',
    body: input,
  })
}

export function runWorkspaceAgent(
  grantId: string,
  mode: 'template' | 'local-model',
): Promise<WorkspaceRunResult> {
  return request<WorkspaceRunResult>('/api/runs', {
    method: 'POST',
    body: { grantId, mode },
  })
}

export function reviewWorkspaceDraft(
  draftId: string,
  state: WorkspaceDraftState,
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/drafts/${encodeURIComponent(draftId)}`, {
    method: 'PATCH',
    body: { state },
  })
}

export function revokeWorkspaceGrant(grantId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/grants/${encodeURIComponent(grantId)}/revoke`, {
    method: 'POST',
    body: {},
  })
}

export function exportWorkspaceDrafts(
  grantId: string,
  draftIds: string[],
): Promise<WorkspaceExport> {
  return request<WorkspaceExport>('/api/exports', {
    method: 'POST',
    body: { grantId, draftIds },
  })
}
