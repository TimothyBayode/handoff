import { useId, useState, type RefObject } from 'react'
import { ArrowUpRight, BotMessageSquare, X } from 'lucide-react'
import type { HireFilter } from '../../hires/data'

type Prompt = { label: string; filter?: HireFilter; response?: string }
const prompts: Prompt[] = [
  { label: 'Show failed hires', filter: 'Failed' },
  { label: 'Show active jobs', filter: 'Active' },
  { label: 'How much have I spent?', response: 'Total Spent adds the confirmed payments in this preview. Use Export to download the records you are currently viewing.' },
  { label: 'How are my agents performing?', response: 'Open a hire to see that agent’s sample success rate, average response time, and reputation. The Completed filter shows jobs that finished.' },
  { label: 'What happened with YieldMax?', response: 'The sample YieldMax research job completed. Open the YieldMax hire to read its summary and example output.' },
  { label: 'Can I hire the same agent again?', response: 'Open the original hire and choose Hire Again to revisit that agent’s catalogue listing.' },
]

export default function AskHandoff({
  dialog,
  onFilter,
}: {
  dialog: RefObject<HTMLDialogElement | null>
  onFilter: (filter: HireFilter) => void
}) {
  const titleId = useId()
  const [answer, setAnswer] = useState('')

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
          <p className="hire-muted">Explore your sample hires with shortcuts and example answers.</p>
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
        <p className="hire-muted">Preview helper · Example responses</p>
        {answer && <p className="hire-helper-answer" role="status">{answer}</p>}
        <div className="hire-prompts">{promptButtons}</div>
      </dialog>
    </section>
  )
}
