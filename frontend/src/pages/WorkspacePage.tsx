import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { useHydrated } from '../hydrated'
import {
  bootstrapWorkspace,
  createGrant,
  createImport,
  exportWorkspaceDrafts,
  fetchModelHealth,
  fetchWorkspace,
  reviewWorkspaceDraft,
  revokeWorkspaceGrant,
  runWorkspaceAgent,
  WORKSPACE_AGENTS,
  type ActivationStatus,
  type ModelHealth,
  type WorkspaceAgent,
  type WorkspaceAgentId,
  type WorkspaceDraft,
  type WorkspaceDraftState,
  type WorkspaceGrant,
  type WorkspaceState,
} from '../workspace/api'

const dateTime = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

function formatDateTime(value: number) {
  try {
    return dateTime.format(new Date(value))
  } catch {
    return '—'
  }
}

function agentTitle(id: string | undefined) {
  if (!id) return 'Unknown bot'
  return WORKSPACE_AGENTS.find((agent) => agent.id === id)?.title ?? id
}

function messageOf(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : 'The local workspace could not complete this request.'
}

function WorkspaceShell({ children }: { children: ReactNode }) {
  return (
    <div className="workspace-local-shell">
      <header className="workspace-local-header">
        <a className="workspace-local-brand" href="/" aria-label="Handoff home">
          <img src="/favicon.jpg" alt="" width={30} height={30} />
          <span>Handoff</span>
          <span className="workspace-local-badge">Local workspace</span>
        </a>
        <nav className="workspace-local-nav" aria-label="Local workspace navigation">
          <a href="/agents/">Browse bots</a>
        </nav>
      </header>
      <main className="workspace-local-main">{children}</main>
    </div>
  )
}

function activationSummary(activation: ActivationStatus | null) {
  if (!activation) return 'Checking...'
  if (!activation.configured) return 'Not configured'
  if (activation.active) return `Activated · ${agentTitle(activation.agent)}`
  if (activation.revoked) return 'Revoked'
  if (activation.expired) return 'Expired'
  return 'Not activated'
}

function activationHelp(activation: ActivationStatus | null) {
  if (!activation) return ''
  if (!activation.configured) {
    return 'Templates work without activation. Configure device activation to require a pairing code for local AI.'
  }
  if (activation.active) {
    const expiry = activation.expiresAt ? ` until ${formatDateTime(activation.expiresAt)}` : ''
    return `Local AI is unlocked for ${agentTitle(activation.agent)}${expiry}. Pair another bot from My Hires when needed.`
  }
  return 'Create a pairing code for the bot in My Hires, then run npm run claim:activation on this computer.'
}

function modelSummary(model: ModelHealth | null) {
  if (!model) return 'Checking...'
  if (!model.configured) return 'Not configured'
  return model.available ? `Available · ${model.name ?? 'local model'}` : `Unavailable · ${model.name ?? 'local model'}`
}

function modelHelp(model: ModelHealth | null) {
  if (!model) return ''
  if (!model.configured) return 'Set HANDOFF_MODEL_URL and HANDOFF_MODEL_NAME in .env to enable local AI drafting. Templates work now.'
  if (model.available) return 'The configured local model is reachable on this computer. Only the required draft rows are sent to it.'
  return 'The configured local model is not reachable. Start it or check the model settings before using local AI.'
}

function localAiReadiness(
  model: ModelHealth | null,
  activation: ActivationStatus | null,
  grant: WorkspaceGrant,
): { ready: boolean; reason: string } {
  if (!model?.configured) {
    return { ready: false, reason: 'Local AI is not configured. Set HANDOFF_MODEL_URL and HANDOFF_MODEL_NAME in .env.' }
  }
  if (!model.available) {
    return { ready: false, reason: 'The configured local model is not available. Start it or use the template run.' }
  }
  if (activation?.configured) {
    if (!activation.active) {
      return {
        ready: false,
        reason: 'Local AI needs device activation for this bot. Create a pairing code in My Hires and run npm run claim:activation.',
      }
    }
    if (activation.agent !== grant.agent) {
      return {
        ready: false,
        reason: `This computer is activated for ${agentTitle(activation.agent)}, not ${agentTitle(grant.agent)}.`,
      }
    }
  }
  return { ready: true, reason: '' }
}

type DraftFilter = 'all' | WorkspaceDraftState

export default function WorkspacePage() {
  const hydrated = useHydrated()
  const [reloadKey, setReloadKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [snapshot, setSnapshot] = useState<WorkspaceState | null>(null)
  const [model, setModel] = useState<ModelHealth | null>(null)
  const [activation, setActivation] = useState<ActivationStatus | null>(null)
  const [agentId, setAgentId] = useState<WorkspaceAgentId>('follow-up-desk')
  const [inputName, setInputName] = useState('')
  const [inputContent, setInputContent] = useState('')
  const [selectedInputs, setSelectedInputs] = useState<string[]>([])
  const [days, setDays] = useState(7)
  const [maxRuns, setMaxRuns] = useState(10)
  const [maxDrafts, setMaxDrafts] = useState(3)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [exportLinks, setExportLinks] = useState<Record<string, string>>({})
  const [draftFilter, setDraftFilter] = useState<DraftFilter>('all')

  useEffect(() => {
    if (!hydrated) return
    const controller = new AbortController()
    let cancelled = false
    setLoading(true)
    setLoadError('')
    void (async () => {
      try {
        const boot = await bootstrapWorkspace(controller.signal)
        const state = await fetchWorkspace(controller.signal)
        const health = await fetchModelHealth(controller.signal).catch(() => ({
          configured: boot.model.configured,
          available: false,
          name: boot.model.name,
        }))
        if (cancelled) return
        setSnapshot(state)
        setActivation(state.activation)
        setModel(health)
        setLoading(false)
      } catch (failure) {
        if (cancelled) return
        setLoadError(messageOf(failure))
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [hydrated, reloadKey])

  async function refreshState() {
    const state = await fetchWorkspace()
    setSnapshot(state)
    setActivation(state.activation)
  }

  async function perform(key: string, action: () => Promise<void>) {
    if (busy) return
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (failure) {
      setNotice('')
      setError(messageOf(failure))
    } finally {
      setBusy(null)
    }
  }

  const selectedAgent = WORKSPACE_AGENTS.find((agent) => agent.id === agentId) ?? WORKSPACE_AGENTS[0]
  const imports = snapshot?.imports ?? []
  const agentImports = imports.filter((item) => item.agent === agentId)
  const grants = snapshot?.grants ?? []
  const drafts = snapshot?.drafts ?? []
  const inputNames = new Map(imports.map((item) => [item.id, item.name]))
  const filteredDrafts = draftFilter === 'all' ? drafts : drafts.filter((draft) => draft.state === draftFilter)

  function chooseAgent(nextId: WorkspaceAgentId) {
    if (busy) return
    setAgentId(nextId)
    setSelectedInputs([])
    setInputName('')
    setInputContent('')
    setError('')
    setNotice('')
  }

  function toggleInput(id: string) {
    setSelectedInputs((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id)
      if (current.length >= 3) return current
      return [...current, id]
    })
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 256 * 1024) {
      setError('Choose a file up to 256 KB.')
      event.target.value = ''
      return
    }
    try {
      const text = await file.text()
      setInputName(file.name)
      setInputContent(text)
      setError('')
      setNotice(`Loaded ${file.name}. Save it to store the import in the local workspace.`)
    } catch {
      setError('The browser could not read that file. Try pasting the text instead.')
    }
    event.target.value = ''
  }

  function saveImport() {
    const name = inputName.trim()
    if (!name) {
      setError('Give this import a short name.')
      return
    }
    if (!inputContent.trim()) {
      setError('Add the file content or paste it above.')
      return
    }
    void perform('import', async () => {
      const created = await createImport(agentId, name, inputContent)
      await refreshState()
      setSelectedInputs([created.id])
      setInputName('')
      setInputContent('')
      setNotice(`Saved ${created.name} for ${agentTitle(created.agent)} (${created.count} ${created.count === 1 ? 'item' : 'items'}).`)
    })
  }

  function createPermission() {
    if (!selectedInputs.length) {
      setError('Choose at least one saved import for this bot.')
      return
    }
    if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > 50) {
      setError('Allow between 1 and 50 runs.')
      return
    }
    void perform('grant', async () => {
      const grant = await createGrant({
        inputIds: selectedInputs,
        tools: selectedAgent.tools.all,
        days,
        maxRuns,
        maxDrafts,
      })
      await refreshState()
      setSelectedInputs([])
      setNotice(`Created a ${agentTitle(grant.agent)} permission for ${grant.inputs.length} ${grant.inputs.length === 1 ? 'import' : 'imports'}.`)
    })
  }

  function runGrant(grant: WorkspaceGrant, mode: 'template' | 'local-model') {
    const title = agentTitle(grant.agent)
    void perform(`run:${grant.id}:${mode}`, async () => {
      setNotice(mode === 'local-model'
        ? `Drafting ${title} with the local model on this computer...`
        : `Running ${title} with deterministic templates...`)
      const result = await runWorkspaceAgent(grant.id, mode)
      await refreshState()
      const omitted = typeof result.report?.omittedDrafts === 'number' && result.report.omittedDrafts > 0
        ? ` ${result.report.omittedDrafts} extra ${result.report.omittedDrafts === 1 ? 'item was' : 'items were'} omitted by the draft limit.`
        : ''
      setNotice(`${title} finished. Review the new drafts below.${omitted}`)
    })
  }

  function reviewDraft(draftId: string, state: WorkspaceDraftState) {
    const label = state === 'approved' ? 'approved' : state === 'dismissed' ? 'dismissed' : 'returned to pending'
    void perform(`review:${draftId}:${state}`, async () => {
      await reviewWorkspaceDraft(draftId, state)
      await refreshState()
      setNotice(`Draft ${label}.`)
    })
  }

  function revokeGrant(grant: WorkspaceGrant) {
    void perform(`revoke:${grant.id}`, async () => {
      await revokeWorkspaceGrant(grant.id)
      await refreshState()
      setNotice(`${agentTitle(grant.agent)} permission revoked.`)
    })
  }

  function exportApproved(grant: WorkspaceGrant) {
    const approvedIds = drafts
      .filter((draft) => draft.grant_id === grant.id && draft.state === 'approved')
      .map((draft) => draft.id)
    if (!approvedIds.length) return
    void perform(`export:${grant.id}`, async () => {
      const result = await exportWorkspaceDrafts(grant.id, approvedIds)
      setExportLinks((current) => ({ ...current, [grant.id]: result.url }))
      setNotice(`Export ready for ${agentTitle(grant.agent)}. Download the approved text below.`)
    })
  }

  function checkModel() {
    void perform('model', async () => {
      const health = await fetchModelHealth()
      setModel(health)
      setNotice(health.available
        ? 'The local model is available.'
        : health.configured
          ? 'The local model is configured but not available.'
          : 'No local model is configured. Templates are still available.')
    })
  }

  if (!hydrated) {
    return (
      <WorkspaceShell>
        <section className="workspace-local-panel workspace-local-intro">
          <h1>Local workspace</h1>
          <p className="workspace-local-lead">
            Open this page in a browser with JavaScript to import files, run hosted Handoff bots on this computer,
            review drafts, and export approved text.
          </p>
          <p className="workspace-local-hint">Files and drafts stay in this computer&apos;s local workspace database.</p>
        </section>
      </WorkspaceShell>
    )
  }

  if (loading) {
    return (
      <WorkspaceShell>
        <section className="workspace-local-panel workspace-local-intro" role="status" aria-live="polite">
          <h1>Local workspace</h1>
          <p className="workspace-local-lead">Opening your local workspace on this computer...</p>
        </section>
      </WorkspaceShell>
    )
  }

  if (loadError || !snapshot) {
    return (
      <WorkspaceShell>
        <section className="workspace-local-panel workspace-local-intro" role="alert">
          <h1>Local workspace</h1>
          <p className="workspace-local-lead">{loadError || 'The local workspace did not load.'}</p>
          <p className="workspace-local-hint">
            This page only works from the local workspace on 127.0.0.1. Start it on this computer with npm start.
          </p>
          <div className="workspace-local-actions">
            <button className="workspace-local-button workspace-local-button-primary" type="button" onClick={() => setReloadKey((value) => value + 1)}>
              Try again
            </button>
            <a className="workspace-local-button" href="/agents/">Browse bots</a>
          </div>
        </section>
      </WorkspaceShell>
    )
  }

  return (
    <WorkspaceShell>
      <section className="workspace-local-intro">
        <div>
          <p className="workspace-local-kicker">Runs on this computer</p>
          <h1>Local workspace</h1>
          <p className="workspace-local-lead">
            Choose a hosted bot, add a local file, create a scoped permission, then run it with templates or the
            local AI model. Files, drafts, and exports stay in the local workspace database and are never sent to the
            hosted marketplace.
          </p>
        </div>
        <div className="workspace-local-actions">
          <a className="workspace-local-button" href="/agents/">Browse bots</a>
        </div>
      </section>

      {notice && <p className="workspace-local-notice" role="status">{notice}</p>}
      {error && <p className="workspace-local-error" role="alert">{error}</p>}

      <section className="workspace-local-status-grid" aria-label="Local workspace status">
        <article className="workspace-local-status-card">
          <span className="workspace-local-status-label">Local AI</span>
          <strong>{modelSummary(model)}</strong>
          <p>{modelHelp(model)}</p>
          <button
            className="workspace-local-link-button"
            type="button"
            disabled={busy !== null}
            onClick={checkModel}
          >
            Check model
          </button>
        </article>
        <article className="workspace-local-status-card">
          <span className="workspace-local-status-label">Device activation</span>
          <strong>{activationSummary(activation)}</strong>
          <p>{activationHelp(activation)}</p>
        </article>
        <article className="workspace-local-status-card">
          <span className="workspace-local-status-label">Local storage</span>
          <strong>This computer</strong>
          <p>Imports, permissions, runs, drafts, and exports are stored in the local workspace database.</p>
        </article>
      </section>

      <div className="workspace-local-layout">
        <div className="workspace-local-column">
          <section className="workspace-local-panel" aria-labelledby="workspace-agent-title">
            <div className="workspace-local-panel-heading">
              <div>
                <span className="workspace-local-step">Step 1</span>
                <h2 id="workspace-agent-title">Choose a bot</h2>
              </div>
            </div>
            <div className="workspace-local-agent-grid" role="group" aria-label="Choose a hosted bot">
              {WORKSPACE_AGENTS.map((agent) => (
                <button
                  key={agent.id}
                  type="button"
                  className={`workspace-local-agent${agent.id === agentId ? ' is-selected' : ''}`}
                  aria-pressed={agent.id === agentId}
                  data-agent-id={agent.id}
                  disabled={busy !== null}
                  onClick={() => chooseAgent(agent.id)}
                >
                  <span className="workspace-local-agent-category">{agent.category}</span>
                  <strong>{agent.title}</strong>
                  <span className="workspace-local-agent-description">{agent.description}</span>
                  <span className="workspace-local-agent-input">{agent.inputLabel}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="workspace-local-panel" aria-labelledby="workspace-input-title">
            <div className="workspace-local-panel-heading">
              <div>
                <span className="workspace-local-step">Step 2</span>
                <h2 id="workspace-input-title">Add an input for {selectedAgent.title}</h2>
              </div>
            </div>
            <p className="workspace-local-hint">{selectedAgent.inputHelp}</p>
            <div className="workspace-local-field">
              <label htmlFor="workspace-import-file">Upload a file</label>
              <input
                id="workspace-import-file"
                name="workspace-import-file"
                className="workspace-local-file-input"
                type="file"
                accept=".csv,.txt,.md,text/csv,text/plain,text/markdown"
                disabled={busy !== null}
                onChange={(event) => void loadFile(event)}
              />
              <span className="workspace-local-hint">Up to 256 KB. The file is read in your browser and stored only in this local workspace.</span>
            </div>
            <label className="workspace-local-field" htmlFor="workspace-import-name">
              <span>Input name</span>
              <input
                id="workspace-import-name"
                name="workspace-import-name"
                type="text"
                maxLength={120}
                disabled={busy !== null}
                placeholder={selectedAgent.defaultName}
                value={inputName}
                onChange={(event) => setInputName(event.target.value)}
              />
            </label>
            <label className="workspace-local-field" htmlFor="workspace-import-content">
              <span>{selectedAgent.inputLabel} content</span>
              <textarea
                id="workspace-import-content"
                name="workspace-import-content"
                rows={8}
                disabled={busy !== null}
                placeholder={selectedAgent.placeholder}
                value={inputContent}
                onChange={(event) => setInputContent(event.target.value)}
              />
            </label>
            <div className="workspace-local-form-footer">
              <span className="workspace-local-hint">{inputContent.length.toLocaleString()} characters</span>
              <button
                className="workspace-local-button workspace-local-button-primary"
                type="button"
                data-action="save-import"
                disabled={busy !== null}
                onClick={saveImport}
              >
                {busy === 'import' ? 'Saving import...' : 'Save import'}
              </button>
            </div>
          </section>

          <section className="workspace-local-panel" aria-labelledby="workspace-grant-title">
            <div className="workspace-local-panel-heading">
              <div>
                <span className="workspace-local-step">Step 3</span>
                <h2 id="workspace-grant-title">Create a permission</h2>
              </div>
              <span className="workspace-local-count">{agentImports.length} saved {agentImports.length === 1 ? 'import' : 'imports'}</span>
            </div>
            {agentImports.length === 0 ? (
              <p className="workspace-local-empty">Save an import for {selectedAgent.title} above before creating a permission.</p>
            ) : (
              <fieldset className="workspace-local-import-list">
                <legend>Choose 1 to 3 imports</legend>
                {agentImports.map((item) => {
                  const checked = selectedInputs.includes(item.id)
                  return (
                    <label key={item.id} className="workspace-local-import-item" data-import-id={item.id}>
                      <input
                        type="checkbox"
                        name="workspace-grant-input"
                        checked={checked}
                        disabled={busy !== null || (!checked && selectedInputs.length >= 3)}
                        onChange={() => toggleInput(item.id)}
                      />
                      <span>
                        <strong>{item.name}</strong>
                        <small>{formatDateTime(item.created_at)} · {item.agent}</small>
                      </span>
                    </label>
                  )
                })}
              </fieldset>
            )}
            <div className="workspace-local-grant-settings">
              <label htmlFor="workspace-grant-days">
                <span>Permission days</span>
                <select
                  id="workspace-grant-days"
                  name="workspace-grant-days"
                  value={days}
                  disabled={busy !== null}
                  onChange={(event) => setDays(Number(event.target.value))}
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label htmlFor="workspace-grant-max-runs">
                <span>Max runs</span>
                <input
                  id="workspace-grant-max-runs"
                  name="workspace-grant-max-runs"
                  type="number"
                  min={1}
                  max={50}
                  value={maxRuns}
                  disabled={busy !== null}
                  onChange={(event) => setMaxRuns(Number(event.target.value))}
                />
              </label>
              <label htmlFor="workspace-grant-max-drafts">
                <span>Drafts per run</span>
                <select
                  id="workspace-grant-max-drafts"
                  name="workspace-grant-max-drafts"
                  value={maxDrafts}
                  disabled={busy !== null}
                  onChange={(event) => setMaxDrafts(Number(event.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <p className="workspace-local-hint">
              Tools allowed: {selectedAgent.tools.read}, {selectedAgent.tools.draft}, and {selectedAgent.tools.export}. Other bots stay outside this permission.
            </p>
            <div className="workspace-local-form-footer">
              <span className="workspace-local-hint">Only the selected imports can be read under this permission.</span>
              <button
                className="workspace-local-button workspace-local-button-primary"
                type="button"
                data-action="create-grant"
                disabled={busy !== null || selectedInputs.length === 0}
                onClick={createPermission}
              >
                {busy === 'grant' ? 'Creating permission...' : 'Create permission'}
              </button>
            </div>
          </section>
        </div>

        <div className="workspace-local-column">
          <section className="workspace-local-panel" aria-labelledby="workspace-permissions-title">
            <div className="workspace-local-panel-heading">
              <div>
                <span className="workspace-local-step">Step 4</span>
                <h2 id="workspace-permissions-title">Run a permission</h2>
              </div>
              <span className="workspace-local-count">{grants.length} {grants.length === 1 ? 'permission' : 'permissions'}</span>
            </div>
            {grants.length === 0 ? (
              <p className="workspace-local-empty">Create a permission on the left to run a bot on its imports.</p>
            ) : (
              <div className="workspace-local-grant-list">
                {grants.map((grant) => {
                  const localAi = localAiReadiness(model, activation, grant)
                  const noRuns = grant.used_runs >= grant.max_runs
                  const inactive = grant.state !== 'active'
                  const runDisabled = busy !== null || inactive || noRuns
                  const approvedCount = drafts.filter((draft) => draft.grant_id === grant.id && draft.state === 'approved').length
                  const runningTemplate = busy === `run:${grant.id}:template`
                  const runningLocal = busy === `run:${grant.id}:local-model`
                  const blocker = inactive
                    ? `This permission is ${grant.state}. Create a new permission to run again.`
                    : noRuns
                      ? `This permission has used all ${grant.max_runs} runs. Create a new permission to run again.`
                      : !localAi.ready
                        ? localAi.reason
                        : ''
                  return (
                    <article key={grant.id} className="workspace-local-grant-card" data-grant-id={grant.id} data-state={grant.state}>
                      <div className="workspace-local-grant-head">
                        <div>
                          <strong>{agentTitle(grant.agent)}</strong>
                          <span className="workspace-local-pill" data-state={grant.state}>{grant.state}</span>
                        </div>
                        <span className="workspace-local-count">{grant.used_runs}/{grant.max_runs} runs</span>
                      </div>
                      <p className="workspace-local-grant-inputs">
                        {grant.inputs.map((item) => item.name).join(', ')}
                      </p>
                      <p className="workspace-local-hint">
                        {grant.max_drafts} {grant.max_drafts === 1 ? 'draft' : 'drafts'} per run · expires {formatDateTime(grant.expires_at)}
                      </p>
                      <div className="workspace-local-grant-actions">
                        <button
                          className="workspace-local-button workspace-local-button-primary"
                          type="button"
                          data-action="run-template"
                          disabled={runDisabled}
                          onClick={() => runGrant(grant, 'template')}
                        >
                          {runningTemplate ? 'Running templates...' : 'Run with templates'}
                        </button>
                        <button
                          className="workspace-local-button"
                          type="button"
                          data-action="run-local"
                          disabled={runDisabled || !localAi.ready}
                          title={localAi.ready ? 'Draft with the local model on this computer' : localAi.reason}
                          onClick={() => runGrant(grant, 'local-model')}
                        >
                          {runningLocal ? 'Drafting with local AI...' : 'Run with local AI'}
                        </button>
                        {grant.state === 'active' && (
                          <button
                            className="workspace-local-button workspace-local-button-quiet"
                            type="button"
                            data-action="revoke"
                            disabled={busy !== null}
                            onClick={() => revokeGrant(grant)}
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                      {blocker && <p className="workspace-local-hint">{blocker}</p>}
                      {approvedCount > 0 && (
                        <div className="workspace-local-export-row">
                          <button
                            className="workspace-local-button"
                            type="button"
                            data-action="export"
                            disabled={busy !== null || grant.state !== 'active'}
                            onClick={() => exportApproved(grant)}
                          >
                            {busy === `export:${grant.id}` ? 'Preparing export...' : `Export approved (${approvedCount})`}
                          </button>
                          {exportLinks[grant.id] && (
                            <a className="workspace-local-download" href={exportLinks[grant.id]} download>
                              Download approved export
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="workspace-local-panel" aria-labelledby="workspace-drafts-title">
            <div className="workspace-local-panel-heading">
              <div>
                <span className="workspace-local-step">Step 5</span>
                <h2 id="workspace-drafts-title">Review drafts</h2>
              </div>
              <span className="workspace-local-count">{drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}</span>
            </div>
            <p className="workspace-local-hint">Only approved, unchanged drafts can be exported. Approve each draft before exporting it.</p>
            <div className="workspace-local-draft-filters" role="group" aria-label="Filter drafts">
              {(['all', 'pending', 'approved', 'dismissed'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`workspace-local-filter${draftFilter === value ? ' is-active' : ''}`}
                  aria-pressed={draftFilter === value}
                  onClick={() => setDraftFilter(value)}
                >
                  {value === 'all' ? 'All' : value === 'pending' ? 'Pending' : value === 'approved' ? 'Approved' : 'Dismissed'}
                </button>
              ))}
            </div>
            {filteredDrafts.length === 0 ? (
              <p className="workspace-local-empty">
                {drafts.length === 0 ? 'Run a permission above to draft something for review.' : 'No drafts match this filter.'}
              </p>
            ) : (
              <div className="workspace-local-draft-list">
                {filteredDrafts.map((draft: WorkspaceDraft) => (
                  <article key={draft.id} className="workspace-local-draft" data-draft-id={draft.id} data-state={draft.state}>
                    <div className="workspace-local-draft-head">
                      <div>
                        <strong>{agentTitle(draft.agent)}</strong>
                        <span className="workspace-local-draft-mode">{draft.mode === 'local-model' ? 'Local AI' : 'Template'}</span>
                      </div>
                      <span className="workspace-local-pill" data-state={draft.state}>{draft.state}</span>
                    </div>
                    <p className="workspace-local-draft-meta">
                      {draft.invoice_id} · {draft.customer} · row {draft.source_row}
                      {inputNames.get(draft.input_id) ? ` · ${inputNames.get(draft.input_id)}` : ''}
                    </p>
                    <pre className="workspace-local-draft-body">{draft.body}</pre>
                    <div className="workspace-local-draft-actions">
                      {draft.state !== 'approved' && (
                        <button
                          className="workspace-local-button workspace-local-button-primary"
                          type="button"
                          data-action="approve"
                          disabled={busy !== null}
                          onClick={() => reviewDraft(draft.id, 'approved')}
                        >
                          Approve
                        </button>
                      )}
                      {draft.state !== 'dismissed' && (
                        <button
                          className="workspace-local-button"
                          type="button"
                          data-action="dismiss"
                          disabled={busy !== null}
                          onClick={() => reviewDraft(draft.id, 'dismissed')}
                        >
                          Dismiss
                        </button>
                      )}
                      {draft.state !== 'pending' && (
                        <button
                          className="workspace-local-button workspace-local-button-quiet"
                          type="button"
                          data-action="reset"
                          disabled={busy !== null}
                          onClick={() => reviewDraft(draft.id, 'pending')}
                        >
                          Return to pending
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </WorkspaceShell>
  )
}
