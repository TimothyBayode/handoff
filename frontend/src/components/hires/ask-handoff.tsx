import { useId, useState, type RefObject } from 'react'
import { ArrowUpRight, BotMessageSquare, X } from 'lucide-react'
import { formatDate, formatPi, summarizeHires, type Hire, type HireFilter } from '../../hires/data'

type Prompt = { label: string; filter?: HireFilter; response?: string }

function buildPrompts(hires: Hire[]): Prompt[] {
  const summary = summarizeHires(hires)
  const active = hires.filter(hire => hire.kind === 'access')
  const pending = hires.filter(hire => hire.kind === 'payment')
  return [
    { label: 'Show active access', filter: 'Active' },
    { label: 'Show pending payments', filter: 'Pending' },
    {
      label: 'How much have I spent?',
      response: summary.active
        ? `Confirmed bot access totals ${formatPi(summary.spentStroops)} across ${summary.active} active ${summary.active === 1 ? 'record' : 'records'}. Pending checkouts are not counted until Pi confirms them.`
        : 'No confirmed Pi access payment is recorded on this account yet. Pending checkouts are not counted until Pi confirms them.',
    },
    {
      label: 'What is pending?',
      response: pending.length
        ? `${pending.length} ${pending.length === 1 ? 'checkout is' : 'checkouts are'} waiting on Pi: ${pending.map(hire => `${hire.agent} (${hire.status.toLowerCase()}, ${formatPi(hire.amountStroops)})`).join('; ')}.`
        : 'Nothing is awaiting payment. Every checkout on this account has completed.',
    },
    {
      label: 'Which bots do I have access to?',
      response: active.length
        ? `${active.map(hire => `${hire.agent}${hire.expiresAt ? ` until ${formatDate(hire.expiresAt)}` : ''}`).join('; ')}.`
        : 'You do not have active bot access yet. Hire a hosted bot from the marketplace to start a 30-day access record.',
    },
    {
      label: 'How do I export my records?',
      response: 'Choose the export button above to download a CSV or Excel workbook, or open a print-ready copy. Exports include only the records matching the current filter and search.',
    },
  ]
}

export default function AskHandoff({
  dialog,
  onFilter,
  hires,
}: {
  dialog: RefObject<HTMLDialogElement | null>
  onFilter: (filter: HireFilter) => void
  hires: Hire[]
}) {
  const titleId = useId()
  const [answer, setAnswer] = useState('')
  const prompts = buildPrompts(hires)

  function selectPrompt(prompt: Prompt) {
    if (prompt.filter) {
      onFilter(prompt.filter)
      dialog.current?.close()
    } else if (prompt.response) {
      setAnswer(prompt.response)
      if (!dialog.current?.open) dialog.current?.showModal()
    }
  }

  const promptButtons = prompts.map((prompt) => (
    <button key={prompt.label} type="button" className="hire-prompt" onClick={() => selectPrompt(prompt)}>
      {prompt.label}
    </button>
  ))

  return (
    <section className="hire-section hire-ask" aria-labelledby="ask-handoff-title">
      <div className="hire-ask-heading">
        <span className="hire-summary-icon"><BotMessageSquare size={21} aria-hidden="true" /></span>
        <div>
          <h2 id="ask-handoff-title">Ask Handoff</h2>
          <p className="hire-muted">Jump to a status filter or get a summary of your real hire records.</p>
        </div>
        <button type="button" className="hire-button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
          Open helper <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="hire-prompts">{promptButtons}</div>
      <dialog ref={dialog} className="hires-dialog hire-helper" aria-labelledby={titleId}>
        <div className="hires-dialog-heading">
          <h2 id={titleId}>Ask Handoff</h2>
          <form method="dialog">
            <button type="submit" className="hires-menu-button" aria-label="Close Ask Handoff"><X size={19} aria-hidden="true" /></button>
          </form>
        </div>
        <p className="hire-muted">Account helper · Answers use your current hire records</p>
        {answer && <p className="hire-helper-answer" role="status">{answer}</p>}
        <div className="hire-prompts">{promptButtons}</div>
      </dialog>
    </section>
  )
}
