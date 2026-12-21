import { useId, useRef, useState } from 'react'
import { ArrowUpRight, BotMessageSquare, X } from 'lucide-react'
import type { Device } from '../../commerce'
import {
  formatPi,
  summarizeHires,
  type Hire,
} from '../../hires/data'
import type { ActivityEvent, ActivityFilter } from '../../activity/data'

type Prompt = { label: string; filter?: ActivityFilter; response?: string }

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}

function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime()
}

function thisMonthStroops(hires: Hire[]) {
  const now = new Date()
  const start = startOfMonth(now)
  const end = endOfMonth(now)
  let total = 0n
  let count = 0
  for (const hire of hires) {
    if (hire.kind !== 'access') continue
    const time = Date.parse(hire.startedAt)
    if (!Number.isFinite(time) || time < start || time >= end) continue
    try {
      total += BigInt(hire.amountStroops || '0')
      count += 1
    } catch {
      // Ignore malformed records the same way the hire summary does.
    }
  }
  return { total: total.toString(), count }
}

function buildPrompts({
  hires,
  devices,
  events,
}: {
  hires: Hire[]
  devices: Device[]
  events: ActivityEvent[]
}): Prompt[] {
  const month = thisMonthStroops(hires)
  const summary = summarizeHires(hires)
  const hireCounts = new Map<string, number>()
  for (const hire of hires) {
    hireCounts.set(hire.agent, (hireCounts.get(hire.agent) ?? 0) + 1)
  }
  const topAgent = [...hireCounts.entries()].sort((left, right) => right[1] - left[1])[0]
  const activeDevices = devices.filter(device => !device.revoked_at)
  const revokedDevices = devices.filter(device => device.revoked_at)

  return [
    { label: 'Show me my failed hires', filter: 'Security' },
    { label: 'Show my active jobs', filter: 'Agents' },
    {
      label: 'How much have I spent this month?',
      response: month.count
        ? `You've spent ${formatPi(month.total)} across ${month.count} confirmed access ${month.count === 1 ? 'record' : 'records'} this month. Pending checkouts are not counted until Pi confirms them.`
        : 'No confirmed Pi access payments are recorded this month yet. Pending checkouts are not counted until Pi confirms them.',
    },
    {
      label: 'Which agent have I hired most?',
      response: topAgent
        ? `${topAgent[0]} is your most-hired hosted bot with ${topAgent[1]} ${topAgent[1] === 1 ? 'record' : 'records'} (${summary.total} total ${summary.total === 1 ? 'hire' : 'hires'}). Activity reflects your recorded hires and devices, not task performance scores.`
        : 'You have not hired a hosted bot yet. Browse the marketplace to start an access record.',
    },
    {
      label: 'What devices are paired?',
      response: devices.length
        ? `${activeDevices.length} active and ${revokedDevices.length} revoked ${devices.length === 1 ? 'device' : 'devices'}: ${devices.map(device => `${device.name} (${device.revoked_at ? 'revoked' : 'active'})`).join('; ')}.`
        : 'No devices are paired yet. Create a pairing code from My Hires to activate the local Handoff workspace.',
    },
    {
      label: 'How do I export activity?',
      response: `Choose Export above to download CSV or Excel, or open a print-ready PDF. The export includes the ${events.length} ${events.length === 1 ? 'event' : 'events'} matching your current filters and search.`,
    },
  ]
}

export default function ActivityAskHandoff({
  hires,
  devices,
  events,
  onFilter,
}: {
  hires: Hire[]
  devices: Device[]
  events: ActivityEvent[]
  onFilter: (filter: ActivityFilter) => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [answer, setAnswer] = useState('')
  const prompts = buildPrompts({ hires, devices, events })

  function choosePrompt(prompt: Prompt) {
    if (prompt.filter) {
      onFilter(prompt.filter)
      dialog.current?.close()
    } else if (prompt.response) {
      setAnswer(prompt.response)
    }
  }

  const promptButtons = prompts.map(prompt => (
    <button
      key={prompt.label}
      type="button"
      className="hire-prompt"
      onClick={() => choosePrompt(prompt)}
    >
      {prompt.label}
    </button>
  ))

  return (
    <section className="hire-section hire-ask activity-ask" aria-labelledby="ask-handoff-title">
      <div className="hire-ask-heading">
        <span className="hire-summary-icon">
          <BotMessageSquare size={21} aria-hidden="true" />
        </span>
        <div>
          <h2 id="ask-handoff-title">Ask Handoff</h2>
          <p className="hire-muted">
            Jump to an activity filter or ask about your live account records.
          </p>
        </div>
        <button
          type="button"
          className="hire-button"
          aria-haspopup="dialog"
          onClick={() => dialog.current?.showModal()}
        >
          Open helper <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="hire-prompts">{promptButtons}</div>
      {answer && (
        <p className="hire-helper-answer activity-ask-answer" role="status">{answer}</p>
      )}
      <dialog ref={dialog} className="hires-dialog hire-helper" aria-labelledby={titleId}>
        <div className="hires-dialog-heading">
          <h2 id={titleId}>Ask Handoff</h2>
          <form method="dialog">
            <button type="submit" className="hires-menu-button" aria-label="Close Ask Handoff">
              <X size={19} aria-hidden="true" />
            </button>
          </form>
        </div>
        <p className="hire-muted">Activity helper · Answers use your current account records</p>
        {answer && <p className="hire-helper-answer" role="status">{answer}</p>}
        <div className="hire-prompts">{promptButtons}</div>
      </dialog>
    </section>
  )
}
