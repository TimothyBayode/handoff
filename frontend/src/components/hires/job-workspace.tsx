import { useEffect, useId, useState } from 'react'
import { Check, Download, RotateCcw, X } from 'lucide-react'
import {
  downloadJobExport,
  exportJob,
  jobErrorCopy,
  reviewDraft,
  saveTextDownload,
  type Draft,
  type DraftState,
  type Job,
} from '../../commerce'
import { formatDateAndTime, type HireStatus } from '../../hires/data'
import { jobReportMetrics } from '../../hires/workflows'
import { HireStatusBadge } from './hire-list'

function jobStatus(state: Job['state']): HireStatus {
  if (state === 'running') return 'Running'
  if (state === 'failed') return 'Failed'
  return 'Completed'
}

const draftStateLabel: Record<DraftState, string> = {
  pending: 'Awaiting review',
  approved: 'Approved',
  dismissed: 'Dismissed',
}

export default function JobWorkspace({
  job,
  drafts: incomingDrafts,
  onReload,
}: {
  job: Job
  drafts: Draft[]
  onReload: () => void
}) {
  const headingId = useId()
  const [drafts, setDrafts] = useState(incomingDrafts)
  const [busyDraft, setBusyDraft] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    setDrafts(incomingDrafts)
  }, [incomingDrafts])

  const approved = drafts.filter(draft => draft.state === 'approved')
  const metrics = jobReportMetrics(job.agent, job.report)
  const omitted = job.report && typeof job.report.omittedDrafts === 'number'
    ? job.report.omittedDrafts
    : 0
  const failureCopy = job.state === 'failed'
    ? jobErrorCopy(
        { code: job.error_code ?? undefined },
        'This hosted job failed before producing drafts. Any reserved credit was refunded.',
      )
    : ''

  async function review(draft: Draft, state: DraftState) {
    if (busyDraft || exporting) return
    setBusyDraft(draft.id)
    setError('')
    setStatus('')
    try {
      const updated = await reviewDraft(job.id, draft.id, state)
      setDrafts(current => current.map(item => item.id === updated.id ? updated : item))
      onReload()
    } catch (failure) {
      setError(jobErrorCopy(failure))
    } finally {
      setBusyDraft(null)
    }
  }

  async function exportApproved() {
    if (exporting || busyDraft) return
    setError('')
    setStatus('')
    const draftIds = approved.map(draft => draft.id)
    if (!draftIds.length) {
      setError(jobErrorCopy({ code: 'BAD_SELECTION' }))
      return
    }
    setExporting(true)
    try {
      const created = await exportJob(job.id, draftIds)
      const file = await downloadJobExport(job.id, created.id)
      const filename = file.filename || created.filename
      saveTextDownload(filename, file.content)
      setStatus(`Exported ${approved.length} approved ${approved.length === 1 ? 'draft' : 'drafts'} as ${filename}.`)
    } catch (failure) {
      setError(jobErrorCopy(failure, 'Handoff could not export these drafts. Try again.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="job-workspace" aria-labelledby={headingId}>
      <div className="hire-section-heading job-workspace-heading">
        <div>
          <span className="hire-detail-label">Hosted job</span>
          <h3 id={headingId}>{job.name}</h3>
        </div>
        <HireStatusBadge status={jobStatus(job.state)} />
      </div>

      {failureCopy && (
        <p className="job-failure" role="alert">{failureCopy}</p>
      )}

      {metrics.length > 0 && (
        <dl className="job-report-grid" aria-label="Workflow report">
          {metrics.map(metric => (
            <div key={metric.key}>
              <dt>{metric.label}</dt>
              <dd>{metric.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {omitted > 0 && (
        <p className="hire-muted job-omitted-note">
          {omitted} more qualifying {omitted === 1 ? 'item was' : 'items were'} omitted because
          each job produces at most 5 drafts.
        </p>
      )}

      <div className="job-drafts-head">
        <h4>Drafts</h4>
        <span className="hire-count">
          {approved.length} of {drafts.length} approved
        </span>
      </div>

      {drafts.length === 0 ? (
        <p className="hire-empty" role="status">
          {job.state === 'failed'
            ? 'No drafts were produced for this failed job.'
            : 'No drafts are recorded for this job.'}
        </p>
      ) : (
        <ol className="job-drafts" aria-label="Job drafts">
          {drafts.map(draft => {
            const pending = busyDraft === draft.id
            return (
              <li key={draft.id} className="job-draft" data-state={draft.state}>
                <div className="job-draft-head">
                  <div>
                    <strong>{draft.item_label || draft.item_id || 'Draft'}</strong>
                    <p className="hire-muted job-draft-meta">
                      {draft.item_id && draft.item_label ? `${draft.item_id} · ` : ''}
                      Source row {draft.source_row} · {draft.input_name || job.name}
                    </p>
                  </div>
                  <span className="job-draft-state" data-state={draft.state}>
                    {draftStateLabel[draft.state]}
                  </span>
                </div>
                <pre className="job-draft-body">{draft.body}</pre>
                <div className="job-draft-actions">
                  <button
                    type="button"
                    className="hire-button job-draft-approve"
                    aria-pressed={draft.state === 'approved'}
                    disabled={pending || exporting || draft.state === 'approved'}
                    onClick={() => void review(draft, 'approved')}
                  >
                    <Check size={15} aria-hidden="true" />
                    {draft.state === 'approved' ? 'Approved' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    className="hire-button"
                    aria-pressed={draft.state === 'dismissed'}
                    disabled={pending || exporting || draft.state === 'dismissed'}
                    onClick={() => void review(draft, 'dismissed')}
                  >
                    <X size={15} aria-hidden="true" />
                    {draft.state === 'dismissed' ? 'Dismissed' : 'Dismiss'}
                  </button>
                  {draft.state !== 'pending' && (
                    <button
                      type="button"
                      className="hire-button"
                      disabled={pending || exporting}
                      onClick={() => void review(draft, 'pending')}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      Reset
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {status && <p className="hire-helper-answer" role="status">{status}</p>}
      {error && <p className="hire-export-error" role="alert">{error}</p>}

      <div className="job-export-row">
        <div>
          <button
            type="button"
            className="hire-button hire-primary"
            aria-busy={exporting}
            disabled={exporting || Boolean(busyDraft) || approved.length === 0}
            onClick={() => void exportApproved()}
          >
            <Download size={15} aria-hidden="true" />
            {exporting ? 'Preparing export…' : 'Export approved text'}
          </button>
          <p className="hire-muted">
            {approved.length === 0
              ? 'Approve at least one draft to export its final text.'
              : `Export ${approved.length} approved ${approved.length === 1 ? 'draft' : 'drafts'} as a plain text file.`}
          </p>
        </div>
        <p className="hire-muted job-expiry">
          Uploaded input and drafts expire <time dateTime={new Date(job.expires_at).toISOString()}>
            {formatDateAndTime(job.expires_at)}
          </time>.
        </p>
      </div>
    </section>
  )
}
