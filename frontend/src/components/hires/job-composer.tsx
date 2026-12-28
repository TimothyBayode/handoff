import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { FileUp, Send, ShieldCheck, X } from 'lucide-react'
import { createJob, jobErrorCopy, type JobResult } from '../../commerce'
import { agentHref } from '../../hires/data'
import { hostedWorkflow } from '../../hires/workflows'

const MAX_INPUT_BYTES = 256 * 1024
const MAX_NAME_LENGTH = 120
const encoder = new TextEncoder()

function inputBytes(value: string) {
  return encoder.encode(value).length
}

function makeIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() ??
    `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export default function JobComposer({
  agentId,
  agentTitle,
  availableCredits,
  onCreated,
  onReload,
}: {
  agentId: string
  agentTitle: string
  availableCredits: number
  onCreated: (result: JobResult) => void
  onReload: () => void
}) {
  const workflow = hostedWorkflow(agentId)
  const prefix = useId()
  const nameId = `${prefix}-name`
  const contentId = `${prefix}-content`
  const fileId = `${prefix}-file`
  const helpId = `${prefix}-help`
  const privacyId = `${prefix}-privacy`
  const fileInput = useRef<HTMLInputElement>(null)
  const idempotencyKey = useRef<string | null>(null)
  const [name, setName] = useState(workflow?.defaultName ?? 'job-input.txt')
  const [content, setContent] = useState('')
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [readingFile, setReadingFile] = useState(false)
  const [error, setError] = useState('')

  const inputLabel = workflow?.inputLabel ?? 'Job input'
  const placeholder = workflow?.placeholder ??
    'Paste the text or upload the file you want this hosted bot to work on.'
  const hasCredit = availableCredits > 0

  function editContent(next: string) {
    idempotencyKey.current = null
    setContent(next)
    setError('')
  }

  function editName(next: string) {
    idempotencyKey.current = null
    setName(next)
    setError('')
  }

  function clearInput() {
    idempotencyKey.current = null
    setContent('')
    setName(workflow?.defaultName ?? 'job-input.txt')
    setFileName('')
    setError('')
    if (fileInput.current) fileInput.current.value = ''
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setReadingFile(true)
    setError('')
    try {
      if (file.size > MAX_INPUT_BYTES) {
        setError('Choose a file up to 256 KB.')
        if (fileInput.current) fileInput.current.value = ''
        return
      }
      const text = await file.text()
      if (inputBytes(text) > MAX_INPUT_BYTES) {
        setError('Choose a file up to 256 KB.')
        if (fileInput.current) fileInput.current.value = ''
        return
      }
      idempotencyKey.current = null
      setContent(text)
      setName(file.name.slice(0, MAX_NAME_LENGTH))
      setFileName(file.name)
    } catch {
      setError('Handoff could not read that file. Upload a CSV, Markdown, or plain text file.')
    } finally {
      setReadingFile(false)
    }
  }

  async function submitJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || readingFile) return
    setError('')
    const trimmedName = name.trim()
    if (!trimmedName || trimmedName.length > MAX_NAME_LENGTH) {
      setError('Use a short input name of 120 characters or fewer.')
      return
    }
    if (!content.trim()) {
      setError(`Add or upload the input for ${agentTitle} first.`)
      return
    }
    if (inputBytes(content) > MAX_INPUT_BYTES) {
      setError('Choose a file up to 256 KB.')
      return
    }
    if (!hasCredit) {
      setError(jobErrorCopy({ code: 'NO_JOB_CREDIT' }))
      return
    }
    setBusy(true)
    if (!idempotencyKey.current) idempotencyKey.current = makeIdempotencyKey()
    try {
      const result = await createJob({
        agent: agentId,
        name: trimmedName,
        content,
        idempotencyKey: idempotencyKey.current,
      })
      idempotencyKey.current = null
      clearInput()
      onCreated(result)
    } catch (failure) {
      setError(jobErrorCopy(failure))
      onReload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="job-composer" onSubmit={(event) => void submitJob(event)}>
      <div className="job-composer-head">
        <span className="job-field-label">{inputLabel}</span>
        <div className="job-composer-tools">
          {content && (
            <button
              type="button"
              className="hire-text-link job-clear-button"
              disabled={busy || readingFile}
              onClick={clearInput}
            >
              <X size={14} aria-hidden="true" /> Clear
            </button>
          )}
          <input
            ref={fileInput}
            id={fileId}
            className="job-file-input"
            type="file"
            accept={workflow?.fileAccept ?? '.csv,.md,.txt,text/csv,text/plain,text/markdown'}
            disabled={busy || readingFile}
            onChange={(event) => void loadFile(event)}
          />
          <label
            className="hire-button job-upload-button"
            htmlFor={fileId}
            aria-disabled={busy || readingFile}
          >
            <FileUp size={16} aria-hidden="true" />
            {readingFile ? 'Reading file…' : 'Upload file'}
          </label>
        </div>
      </div>

      {workflow && (
        <p className="hire-muted job-input-help" id={helpId}>{workflow.inputHelp}</p>
      )}

      <div className="job-fields">
        <div className="job-field job-field-name">
          <label className="job-field-label" htmlFor={nameId}>Input name</label>
          <input
            id={nameId}
            name="name"
            type="text"
            className="job-name-input"
            maxLength={MAX_NAME_LENGTH}
            autoComplete="off"
            disabled={busy}
            value={name}
            onChange={(event) => editName(event.target.value)}
          />
        </div>
        <div className="job-field job-field-content">
          <label className="job-field-label" htmlFor={contentId}>
            {fileName ? `Input from ${fileName}` : `${inputLabel} text`}
          </label>
          <textarea
            id={contentId}
            name="content"
            rows={8}
            aria-describedby={workflow ? helpId : undefined}
            placeholder={placeholder}
            disabled={busy}
            value={content}
            onChange={(event) => editContent(event.target.value)}
          />
        </div>
      </div>

      <p className="job-privacy hire-muted" id={privacyId}>
        <ShieldCheck size={16} aria-hidden="true" />
        <span>
          Your input is uploaded to Handoff&apos;s server, and draft rows needed to compose this
          job are sent to the hosted AI provider. {agentTitle} keeps the uploaded input and
          generated drafts until this job expires, according to HANDOFF_JOB_RETENTION_DAYS
          (1–365 days; default 30). Review drafts before exporting; each run uses one job credit.
        </span>
      </p>

      {!hasCredit && (
        <p className="job-credit-empty" role="status">
          No job credit is left for {agentTitle}.{' '}
          <a className="hire-text-link" href={agentHref(agentId)}>
            Buy another job
          </a>{' '}
          to run this bot.
        </p>
      )}

      {error && <p className="hire-export-error" role="alert">{error}</p>}

      <div className="job-composer-foot">
        <span className="hire-muted">
          {hasCredit
            ? `${availableCredits} ${availableCredits === 1 ? 'job credit' : 'job credits'} ready for ${agentTitle}`
            : 'Buy a job credit to run this bot'}
        </span>
        <button
          className="hire-button hire-primary"
          type="submit"
          aria-busy={busy}
          aria-describedby={privacyId}
          disabled={busy || readingFile || !hasCredit}
        >
          <Send size={15} aria-hidden="true" />
          {busy ? 'Running hosted job…' : 'Run hosted job · 1 credit'}
        </button>
      </div>
    </form>
  )
}
