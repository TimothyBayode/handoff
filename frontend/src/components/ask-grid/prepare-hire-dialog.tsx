import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { Send, X } from 'lucide-react'
import { agentAvatarUrl } from '../../agent-avatar'
import type { CatalogueAgent } from '../../commerce'
import { hireAgent } from '../../commerce'
import { hireHref } from '../../hires/data'
import { navigate } from '../../navigate'

function isDialogBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < left ||
    event.clientX >= right ||
    event.clientY < top ||
    event.clientY >= bottom
  )
}

export default function PrepareHireDialog({
  agent,
  network,
  onClose,
}: {
  agent: CatalogueAgent | null
  network: string
  onClose: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  const [hiring, setHiring] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const node = dialog.current
    if (!agent || !node) return
    setHiring(false)
    setStatus('')
    setError('')
    if (!node.open) node.showModal()
    return () => {
      if (node.open) node.close()
    }
  }, [agent])

  async function reviewAndHire() {
    if (!agent || hiring) return
    setHiring(true)
    setError('')
    setStatus('Opening Pi checkout…')
    try {
      const result = await hireAgent(agent.id, setStatus)
      setStatus('Job credit added. Opening its desk…')
      dialog.current?.close()
      navigate(hireHref(result.credit.id))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The hire did not finish.')
      setStatus('')
    } finally {
      setHiring(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="hires-dialog ask-hire-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (hiring) event.preventDefault()
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = isDialogBackdrop(event)
      }}
      onClick={(event) => {
        const shouldClose = pressedBackdrop.current && isDialogBackdrop(event)
        pressedBackdrop.current = false
        if (shouldClose && !hiring) event.currentTarget.close()
      }}
      onClose={() => {
        if (!hiring) onClose()
      }}
    >
      {agent && (
        <>
          <div className="hires-dialog-heading">
            <div>
              <span className="hire-detail-label">Prepare hire</span>
              <h2 id={titleId}>{agent.title}</h2>
            </div>
            <button
              type="button"
              className="hires-menu-button"
              aria-label="Close prepare hire"
              disabled={hiring}
              onClick={() => dialog.current?.close()}
            >
              <X size={19} aria-hidden="true" />
            </button>
          </div>
          <div className="ask-hire-agent">
            <img src={agentAvatarUrl(agent.title)} alt="" />
            <p>{agent.description}</p>
          </div>
          <dl className="ask-hire-details">
            <div><dt>Selected agent</dt><dd>{agent.title}</dd></div>
            <div><dt>Estimated cost</dt><dd>{agent.price} Pi</dd></div>
            <div><dt>Network</dt><dd>{network}</dd></div>
            <div><dt>Job credit</dt><dd>1 hosted job run</dd></div>
          </dl>
          <p className="hire-muted">
            Handoff will prepare one job credit for {agent.title}. No Pi transaction
            starts until you review and approve it in Pi Browser. After checkout, open its desk in My Hires to submit work.
          </p>
          {status && <p className="hire-helper-answer" role="status">{status}</p>}
          {error && <p className="hire-export-error" role="alert">{error}</p>}
          <div className="ask-hire-actions">
            <button
              type="button"
              className="hire-button"
              disabled={hiring}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button
              type="button"
              className="hire-button hire-primary"
              aria-busy={hiring}
              disabled={hiring}
              onClick={() => void reviewAndHire()}
            >
              <Send size={15} aria-hidden="true" />
              {hiring ? 'Preparing…' : 'Review & Hire'}
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
