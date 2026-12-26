import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowUpRight, Check, X } from 'lucide-react'
import { HireAgent, HireStatusBadge } from '../components/hires/hire-list'
import HiresShell from '../components/hires/hires-shell'
import { reuseDeliverable, reviseDeliverable } from '../commerce'
import {
  agentHref, formatDateAndTime, formatDelivery, formatPi,
} from '../hires/data'
import { useAccountData } from '../purchases'

function actionError(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export default function HireDetailPage({ hireId }: { hireId: string | null }) {
  const { hires, purchases, loading, signedOut, error, hydrated, reload } = useAccountData()
  const [busy, setBusy] = useState<'reuse' | 'revise' | null>(null)
  const [revision, setRevision] = useState('')
  const [actionFailure, setActionFailure] = useState('')
  const hire = hireId ? hires.find(item => item.id === hireId) ?? null : null
  const versions = hire
    ? (purchases?.deliverables ?? [])
      .filter(item => item.entitlement_id === hire.id)
      .sort((left, right) => right.version - left.version)
    : []
  const latest = versions[0] ?? null

  async function reuseBrief(deliverableId: string) {
    if (busy) return
    setBusy('reuse')
    setActionFailure('')
    try {
      await reuseDeliverable(deliverableId)
      reload()
    } catch (failure) {
      setActionFailure(actionError(failure, 'Handoff could not reuse this brief. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  async function requestRevision(event: FormEvent<HTMLFormElement>, deliverableId: string) {
    event.preventDefault()
    if (busy) return
    const note = revision.trim()
    if (note.length < 3) {
      setActionFailure('Describe the change you want in at least 3 characters.')
      return
    }
    setBusy('revise')
    setActionFailure('')
    try {
      await reviseDeliverable(deliverableId, note)
      setRevision('')
      reload()
    } catch (failure) {
      setActionFailure(actionError(failure, 'Handoff could not request this revision. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <HiresShell>
      <a className="hire-back" href="/hires/"><ArrowLeft size={17} aria-hidden="true" /> My Hires</a>
      {!hydrated || signedOut ? (
        <section className="hire-state" aria-labelledby="hire-signin-title">
          <h2 id="hire-signin-title">Sign in to view this hire</h2>
          <p className="hire-muted">Sign in with Pi to see the access, payment, and completed work details recorded for this hire.</p>
          <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
        </section>
      ) : loading ? (
        <section className="hire-state" role="status" aria-live="polite">
          <h2>Loading hire details…</h2>
          <p className="hire-muted">Checking your Pi account for this record.</p>
        </section>
      ) : error ? (
        <section className="hire-state" role="alert">
          <h2>Hire details could not load</h2>
          <p className="hire-muted">{error}</p>
          <button className="hire-button" type="button" onClick={reload}>Try again</button>
        </section>
      ) : !hire ? (
        <section className="hire-state" aria-labelledby="hire-missing-title">
          <h2 id="hire-missing-title">Hire not found</h2>
          <p className="hire-muted">This hire record is not part of your account, or the link is out of date.</p>
          <a className="hire-button" href="/hires/">Back to My Hires</a>
        </section>
      ) : (
        <>
          <div className="hire-page-heading hire-detail-heading">
            <div>
              <span className="hire-detail-label">{hire.kind === 'access' ? 'Bot access' : 'Pi checkout'}</span>
              <h1>{hire.task}</h1>
              <div className="hire-detail-agent"><HireAgent agent={hire.agent} /><HireStatusBadge status={hire.status} /></div>
            </div>
            <div className="hire-heading-actions">
              <a className="hire-button" href={agentHref(hire.agentId)}>View Bot <ArrowUpRight size={16} aria-hidden="true" /></a>
              <a className="hire-button hire-primary" href={agentHref(hire.agentId)}>
                {hire.kind === 'access' ? 'Hire Again' : 'Open Bot'} <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="hires-panel hire-detail-panel">
            <div className="hire-detail-grid">
              <section className="hire-detail-card" aria-labelledby="hire-job-title">
                <h2 id="hire-job-title">{hire.kind === 'access' ? 'Access details' : 'Checkout details'}</h2>
                <dl>
                  <div><dt>Bot</dt><dd>{hire.agent}</dd></div>
                  <div><dt>Category</dt><dd>{hire.category}</dd></div>
                  <div><dt>Status</dt><dd>{hire.status}</dd></div>
                  <div><dt>Started</dt><dd><time dateTime={hire.startedAt}>{formatDateAndTime(hire.startedAt)}</time></dd></div>
                  {hire.expiresAt && (
                    <div><dt>Expires</dt><dd><time dateTime={hire.expiresAt}>{formatDateAndTime(hire.expiresAt)}</time></dd></div>
                  )}
                  {hire.completedAt && (
                    <div><dt>Payment completed</dt><dd><time dateTime={hire.completedAt}>{formatDateAndTime(hire.completedAt)}</time></dd></div>
                  )}
                  {hire.state && <div><dt>Checkout state</dt><dd>{hire.state}</dd></div>}
                </dl>
              </section>
              <section className="hire-detail-card" aria-labelledby="hire-payment-title">
                <h2 id="hire-payment-title">Payment</h2>
                <dl>
                  <div><dt>Amount</dt><dd>{formatPi(hire.amountStroops)}</dd></div>
                  <div><dt>Network</dt><dd>{hire.network}</dd></div>
                  <div><dt>Memo</dt><dd>{hire.memo ?? '—'}</dd></div>
                  <div><dt>Transaction hash</dt><dd>{hire.txid ? <code>{hire.txid}</code> : 'Not recorded yet'}</dd></div>
                </dl>
              </section>
            </div>

            {hire.kind === 'payment' && (
              <p className="hire-muted hire-detail-note">
                Completed work appears here after Pi confirms this payment and creates your 30-day access record.
              </p>
            )}

            {hire.kind === 'access' && (
              <section className="hire-deliverable" aria-labelledby="hire-deliverable-title">
                <div className="hire-section-heading hire-deliverable-heading">
                  <div>
                    <span className="hire-detail-label">Completed work</span>
                    <h2 id="hire-deliverable-title">
                      {latest ? `Version ${latest.version}` : 'Shared sample brief'}
                    </h2>
                  </div>
                  {latest && (
                    <span className="hire-count">
                      {latest.quality.passed} of {latest.quality.total} rubric checks passed
                    </span>
                  )}
                </div>
                {!latest ? (
                  <p className="hire-empty">No completed work is recorded for this hire yet. Refresh My Hires or try again shortly.</p>
                ) : (
                  <div className="hire-detail-card hire-deliverable-card">
                    <dl>
                      <div>
                        <dt>Source</dt>
                        <dd>{latest.source === 'shared-studio-sample-v1' ? 'Shared studio sample brief' : latest.source}</dd>
                      </div>
                      <div>
                        <dt>Delivered</dt>
                        <dd><time dateTime={new Date(latest.created_at).toISOString()}>{formatDateAndTime(latest.created_at)}</time></dd>
                      </div>
                      <div><dt>Server processing</dt><dd>{formatDelivery(latest.delivery_ms)}</dd></div>
                      <div>
                        <dt>Output quality</dt>
                        <dd>{latest.quality.passed} of {latest.quality.total} rubric checks passed</dd>
                      </div>
                      {latest.request && (
                        <div><dt>Revision request</dt><dd>{latest.request}</dd></div>
                      )}
                    </dl>

                    <div className="deliverable-rubric">
                      <h3>Rubric checks</h3>
                      <ul className="deliverable-checks">
                        {latest.quality.checks.map((check) => (
                          <li key={check.id} data-passed={check.passed}>
                            {check.passed
                              ? <Check size={15} aria-hidden="true" />
                              : <X size={15} aria-hidden="true" />}
                            <span>{check.passed ? check.label : `Not met: ${check.label}`}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="deliverable-output-wrap">
                      <h3>Completed work</h3>
                      <pre className="deliverable-output" aria-label={`Version ${latest.version} completed work`}>{latest.content}</pre>
                    </div>

                    <div className="deliverable-actions">
                      <div className="deliverable-action-row">
                        <button
                          className="hire-button"
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void reuseBrief(latest.id)}
                        >
                          {busy === 'reuse' ? 'Reusing...' : 'Reuse brief'}
                        </button>
                        <p className="hire-muted">
                          Reuses the same shared studio sample brief and produces a fresh completed version.
                        </p>
                      </div>
                      <form className="deliverable-revision" onSubmit={(event) => void requestRevision(event, latest.id)}>
                        <label htmlFor="revision-request">Request a revision</label>
                        <textarea
                          id="revision-request"
                          name="revision-request"
                          rows={2}
                          minLength={3}
                          maxLength={280}
                          disabled={busy !== null}
                          placeholder="Describe what to change in the completed work..."
                          value={revision}
                          onChange={(event) => setRevision(event.target.value)}
                        />
                        <div className="deliverable-revision-footer">
                          <p className="hire-muted">
                            Re-runs the shared sample with your note attached. Hosted sample drafting is deterministic
                            and makes no hosted AI model call.
                          </p>
                          <button
                            className="hire-button hire-primary"
                            type="submit"
                            disabled={busy !== null || revision.trim().length < 3}
                          >
                            {busy === 'revise' ? 'Requesting...' : 'Request revision'}
                          </button>
                        </div>
                      </form>
                      {actionFailure && <p className="device-error" role="alert">{actionFailure}</p>}
                    </div>
                  </div>
                )}

                {versions.length > 1 && (
                  <div className="deliverable-history">
                    <h3>Version history</h3>
                    <ol>
                      {versions.map((item) => (
                        <li key={item.id} data-current={item.id === latest?.id}>
                          <strong>Version {item.version}</strong>
                          <span>
                            <time dateTime={new Date(item.created_at).toISOString()}>{formatDateAndTime(item.created_at)}</time>
                            {' · '}
                            {item.request
                              ? `Revision: ${item.request}`
                              : item.version === 1
                                ? 'Initial shared sample brief'
                                : 'Reused shared sample brief'}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            )}
          </div>
        </>
      )}
    </HiresShell>
  )
}
