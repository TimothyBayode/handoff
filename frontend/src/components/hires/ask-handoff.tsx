import { useId, useState, type RefObject } from 'react'
import { ArrowUpRight, BotMessageSquare, X } from 'lucide-react'
import { formatDate, formatPi, summarizeHires, type Hire, type HireFilter } from '../../hires/data'

type Prompt = { label: string; filter?: HireFilter; response?: string }

function buildPrompts(hires: Hire[]): Prompt[] {
  const summary = summarizeHires(hires)
  const ready = hires.filter(hire => hire.kind === 'credit' && (hire.remaining ?? 0) > 0)
  const pending = hires.filter(hire => hire.kind === 'payment')
  return [
    { label: 'Show ready credits', filter: 'Credits' },
    { label: 'Show hosted jobs', filter: 'Jobs' },
    { label: 'Show pending payments', filter: 'Pending' },
    {
      label: 'How much have I spent?',
      response: summary.credits
        ? `Confirmed job credit purchases total ${formatPi(summary.spentStroops)} across ${summary.credits} ${summary.credits === 1 ? 'credit record' : 'credit records'}. Pending checkouts are not counted until Pi confirms them.`
        : 'No confirmed Pi job credit payment is recorded on this account yet. Pending checkouts are not counted until Pi confirms them.',
    },
    {
      label: 'What is pending?',
      response: pending.length
        ? `${pending.length} ${pending.length === 1 ? 'checkout is' : 'checkouts are'} waiting on Pi: ${pending.map(hire => `${hire.agent} (${hire.status.toLowerCase()}, ${formatPi(hire.amountStroops)})`).join('; ')}.`
        : 'Nothing is awaiting payment. Every checkout on this account has completed.',
    },
    {
      label: 'Which bots do I have credits for?',
      response: ready.length
        ? `${ready.map(hire => `${hire.agent} (${hire.remaining ?? 0} job ${(hire.remaining ?? 0) === 1 ? 'credit' : 'credits'} ready${hire.expiresAt ? ` until ${formatDate(hire.expiresAt)}` : ''})`).join('; ')}.`
        : 'You do not have a ready job credit yet. Hire a hosted bot from the marketplace to buy one job credit, then open its desk to assign work.',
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
