import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight, RefreshCw } from 'lucide-react'
import AppShell from '../components/app-shell'
import JobComposer from '../components/hires/job-composer'
import JobWorkspace from '../components/hires/job-workspace'
import { HireAgent, HireStatusBadge } from '../components/hires/hire-list'
import { fetchJob, jobErrorCopy, type Draft, type Job, type JobResult } from '../commerce'
import {
  agentHref,
  formatDateAndTime,
  formatPi,
  hireHref,
  hireKindLabel,
} from '../hires/data'
import { hostedWorkflow } from '../hires/workflows'
import { useAccountData } from '../purchases'

type JobDetail = { id: string; job: Job; drafts: Draft[] }

export default function HireDetailPage({ hireId }: { hireId: string | null }) {
  const {
    hires, credits, loading, signedOut, error, hydrated, reload,
  } = useAccountData()
  const [jobDetail, setJobDetail] = useState<JobDetail | null>(null)
  const [jobLoading, setJobLoading] = useState(false)
  const [jobFailure, setJobFailure] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [created, setCreated] = useState<JobResult | null>(null)
  const hire = hireId ? hires.find(item => item.id === hireId) ?? null : null
  const jobId = hire?.kind === 'job' ? hire.id : null

  useEffect(() => {
    if (!jobId) {
      setJobDetail(null)
      setJobFailure('')
      setJobLoading(false)
      return
    }
    const controller = new AbortController()
    setJobLoading(true)
    setJobFailure('')
    void fetchJob(jobId, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      setJobDetail({ id: jobId, job: result.job, drafts: result.drafts })
      setJobLoading(false)
    }).catch((failure) => {
      if (controller.signal.aborted) return
      setJobFailure(jobErrorCopy(failure, 'Handoff could not load this hosted job.'))
      setJobLoading(false)
    })
    return () => controller.abort()
  }, [jobId, refreshKey])

  const liveCredits = useMemo(() => {
    const updated = created?.credit
    if (!updated) return credits
    return credits.some(credit => credit.id === updated.id)
      ? credits.map(credit => credit.id === updated.id ? updated : credit)
      : [...credits, updated]
  }, [credits, created])

  const availableCredits = useMemo(
    () => liveCredits
      .filter(credit => credit.agent === hire?.agentId)
      .reduce((sum, credit) => sum + Math.max(0, credit.remaining), 0),
    [liveCredits, hire?.agentId],
  )

  const usableCredit = hire?.kind === 'job'
    ? hires.find(item =>
        item.kind === 'credit' &&
        item.agentId === hire.agentId &&
        (item.remaining ?? 0) > 0) ?? null
    : null

  function refresh() {
    setRefreshKey(value => value + 1)
    reload()
  }

  const workflow = hire ? hostedWorkflow(hire.agentId) : null

  return (
    <AppShell page="hires">
      <a className="hire-back" href="/hires/"><ArrowLeft size={17} aria-hidden="true" /> My Hires</a>
      {!hydrated || signedOut ? (
        <section className="hire-state" aria-labelledby="hire-signin-title">
          <h2 id="hire-signin-title">Sign in to view this hire</h2>
          <p className="hire-muted">
            Sign in with Pi to see the job credit, hosted job drafts, and payment details recorded for this hire.
          </p>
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
              <span className="hire-detail-label">{hireKindLabel(hire)}</span>
              <h1>{hire.task}</h1>
              <div className="hire-detail-agent">
                <HireAgent agent={hire.agent} />
                <HireStatusBadge status={hire.status} />
              </div>
            </div>
            <div className="hire-heading-actions">
              <a className="hire-button" href={agentHref(hire.agentId)}>
                View Bot <ArrowUpRight size={16} aria-hidden="true" />
              </a>
              {hire.kind === 'job' && (
                <button className="hire-button" type="button" onClick={refresh}>
                  <RefreshCw size={15} aria-hidden="true" /> Refresh
                </button>
              )}
              <a className="hire-button hire-primary" href={agentHref(hire.agentId)}>
                Buy another job <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="hires-panel hire-detail-panel">
            {hire.kind === 'credit' && (
              <>
                <div className="hire-detail-grid">
                  <section className="hire-detail-card" aria-labelledby="hire-credit-title">
                    <h2 id="hire-credit-title">Credit details</h2>
                    <dl>
                      <div><dt>Bot</dt><dd>{hire.agent}</dd></div>
                      <div><dt>Category</dt><dd>{hire.category}</dd></div>
                      <div><dt>Status</dt><dd>{hire.status}</dd></div>
                      <div>
                        <dt>Job credits</dt>
                        <dd>
                          {hire.remaining ?? 0} remaining of {hire.total ?? 1}
                          {' '}({hire.used ?? 0} used)
                        </dd>
                      </div>
                      <div>
                        <dt>Purchased</dt>
                        <dd>
                          <time dateTime={hire.startedAt}>{formatDateAndTime(hire.startedAt)}</time>
                        </dd>
                      </div>
                      {hire.completedAt && (
                        <div>
                          <dt>Payment completed</dt>
                          <dd>
                            <time dateTime={hire.completedAt}>
                              {formatDateAndTime(hire.completedAt)}
                            </time>
                          </dd>
                        </div>
                      )}
                    </dl>
                  </section>
                  <section className="hire-detail-card" aria-labelledby="hire-payment-title">
                    <h2 id="hire-payment-title">Payment</h2>
                    <dl>
                      <div><dt>Amount</dt><dd>{formatPi(hire.amountStroops)}</dd></div>
                      <div><dt>Network</dt><dd>{hire.network}</dd></div>
                      <div><dt>Memo</dt><dd>{hire.memo ?? '—'}</dd></div>
                      <div>
                        <dt>Transaction hash</dt>
                        <dd>{hire.txid ? <code>{hire.txid}</code> : 'Not recorded yet'}</dd>
                      </div>
                    </dl>
                  </section>
                </div>

                <section className="hire-desk" aria-labelledby="hire-desk-title">
                  <div className="hire-section-heading">
                    <div>
                      <span className="hire-detail-label">Agent desk</span>
                      <h2 id="hire-desk-title">Assign work to {hire.agent}</h2>
                    </div>
                    <span className="hire-count">
                      {availableCredits} {availableCredits === 1 ? 'credit' : 'credits'} ready
                    </span>
                  </div>
                  <p className="hire-muted">
                    {workflow?.description ?? hire.description} Write the work request or upload
                    the input, run the hosted job, then review its drafts before exporting.
                  </p>
                  <JobComposer
                    agentId={hire.agentId}
                    agentTitle={hire.agent}
                    availableCredits={availableCredits}
                    onCreated={(result) => {
                      setCreated(result)
                      reload()
                    }}
                    onReload={reload}
                  />
                </section>

                {created && (
                  <section className="hire-job-created" aria-label="New hosted job result">
                    <div className="hire-section-heading">
                      <div>
                        <span className="hire-detail-label">Run complete</span>
                        <h2>Review your new drafts</h2>
                      </div>
                      <a className="hire-button" href={hireHref(created.job.id)}>
                        Open job record <ArrowUpRight size={16} aria-hidden="true" />
                      </a>
                    </div>
                    <JobWorkspace
                      job={created.job}
                      drafts={created.drafts}
                      onReload={reload}
                    />
                  </section>
                )}
              </>
            )}

            {hire.kind === 'job' && (
              <>
                <div className="hire-detail-grid">
                  <section className="hire-detail-card" aria-labelledby="hire-job-details-title">
                    <h2 id="hire-job-details-title">Job details</h2>
                    <dl>
                      <div><dt>Bot</dt><dd>{hire.agent}</dd></div>
                      <div><dt>Category</dt><dd>{hire.category}</dd></div>
                      <div><dt>Status</dt><dd>{hire.status}</dd></div>
                      <div><dt>Input name</dt><dd>{hire.task}</dd></div>
                      <div>
                        <dt>Drafts</dt>
                        <dd>{hire.approvedCount ?? 0} approved of {hire.draftCount ?? 0}</dd>
                      </div>
                      <div>
                        <dt>Started</dt>
                        <dd>
                          <time dateTime={hire.startedAt}>{formatDateAndTime(hire.startedAt)}</time>
                        </dd>
                      </div>
                      {hire.completedAt && (
                        <div>
                          <dt>Finished</dt>
                          <dd>
                            <time dateTime={hire.completedAt}>
                              {formatDateAndTime(hire.completedAt)}
                            </time>
                          </dd>
                        </div>
                      )}
                      {hire.expiresAt && (
                        <div>
                          <dt>Expires</dt>
                          <dd>
                            <time dateTime={hire.expiresAt}>
                              {formatDateAndTime(hire.expiresAt)}
                            </time>
                          </dd>
                        </div>
                      )}
                    </dl>
                  </section>
                  <section className="hire-detail-card" aria-labelledby="hire-run-again-title">
                    <h2 id="hire-run-again-title">Run another job</h2>
                    <p className="hire-muted">
                      One job credit covers one run of {hire.agent} and its draft review. Running
                      again or revising needs another credit.
                    </p>
                    <p className="hire-muted">
                      {usableCredit
                        ? `${hire.agent} has a job credit ready on this account.`
                        : `No job credit is left for ${hire.agent}. Buy another job on the marketplace to start a fresh run.`}
                    </p>
                    <div className="hire-heading-actions">
                      {usableCredit ? (
                        <a className="hire-button hire-primary" href={hireHref(usableCredit.id)}>
                          Open {hire.agent} desk <ArrowUpRight size={16} aria-hidden="true" />
                        </a>
                      ) : (
                        <a className="hire-button hire-primary" href={agentHref(hire.agentId)}>
                          Buy another job <ArrowUpRight size={16} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </section>
                </div>

                <section className="hire-desk" aria-labelledby="hire-job-workspace-title">
                  <div className="hire-section-heading">
                    <div>
                      <span className="hire-detail-label">Hosted work</span>
                      <h2 id="hire-job-workspace-title">{hire.task}</h2>
                    </div>
                  </div>
                  {jobDetail?.id === hire.id ? (
                    <JobWorkspace
                      job={jobDetail.job}
                      drafts={jobDetail.drafts}
                      onReload={reload}
                    />
                  ) : jobFailure ? (
                    <div className="job-load-error" role="alert">
                      <p className="hire-export-error">{jobFailure}</p>
                      <button className="hire-button" type="button" onClick={refresh}>
                        Try again
                      </button>
                    </div>
                  ) : jobLoading ? (
                    <p className="hire-muted" role="status">Loading job drafts…</p>
                  ) : (
                    <p className="hire-muted" role="status">Loading job drafts…</p>
                  )}
                </section>
              </>
            )}

            {hire.kind === 'payment' && (
              <>
                <div className="hire-detail-grid">
                  <section className="hire-detail-card" aria-labelledby="hire-checkout-title">
                    <h2 id="hire-checkout-title">Checkout details</h2>
                    <dl>
                      <div><dt>Bot</dt><dd>{hire.agent}</dd></div>
                      <div><dt>Category</dt><dd>{hire.category}</dd></div>
                      <div><dt>Status</dt><dd>{hire.status}</dd></div>
                      <div><dt>Checkout state</dt><dd>{hire.state ?? hire.status}</dd></div>
                      <div>
                        <dt>Started</dt>
                        <dd>
                          <time dateTime={hire.startedAt}>{formatDateAndTime(hire.startedAt)}</time>
                        </dd>
                      </div>
                      {hire.expiresAt && (
                        <div>
                          <dt>Expires</dt>
                          <dd>
                            <time dateTime={hire.expiresAt}>
                              {formatDateAndTime(hire.expiresAt)}
                            </time>
                          </dd>
                        </div>
                      )}
                    </dl>
                  </section>
                  <section className="hire-detail-card" aria-labelledby="hire-payment-title">
                    <h2 id="hire-payment-title">Payment</h2>
                    <dl>
                      <div><dt>Amount</dt><dd>{formatPi(hire.amountStroops)}</dd></div>
                      <div><dt>Network</dt><dd>{hire.network}</dd></div>
                      <div><dt>Memo</dt><dd>{hire.memo ?? '—'}</dd></div>
                      <div><dt>Transaction hash</dt><dd>Not recorded yet</dd></div>
                    </dl>
                  </section>
                </div>
                <p className="hire-muted hire-detail-note">
                  After Pi confirms this payment, Handoff adds one job credit for {hire.agent}.
                  Open the credit to submit work and review drafts. Pending checkouts do not
                  grant a credit until Pi confirmation.
                </p>
                <div className="hire-heading-actions">
                  <button className="hire-button" type="button" onClick={reload}>
                    <RefreshCw size={15} aria-hidden="true" /> Check status
                  </button>
                  <a className="hire-button hire-primary" href={agentHref(hire.agentId)}>
                    View {hire.agent} <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </AppShell>
  )
}
