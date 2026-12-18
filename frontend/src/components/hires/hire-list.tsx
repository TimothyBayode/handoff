import { Activity, ArrowUpRight, BriefcaseBusiness, ChevronRight, Clock3, Wallet } from 'lucide-react'
import { agentAvatarUrl } from '../../agent-avatar'
import {
  agentHref, formatDate, formatPi, hireHref, relativeStart, summarizeHires,
  type Hire, type HireStatus,
} from '../../hires/data'

export function HireAgent({ agent }: { agent: Hire['agent'] }) {
  return (
    <span className="hire-agent">
      <img src={agentAvatarUrl(agent)} alt="" width={38} height={38} />
      <strong>{agent}</strong>
    </span>
  )
}

export function HireStatusBadge({ status }: { status: HireStatus }) {
  return (
    <span className="hire-status" data-status={status.toLowerCase().replaceAll(' ', '-')}>
      <span aria-hidden="true" /> {status}
    </span>
  )
}

export function HireSummary({ hires }: { hires: Hire[] }) {
  const summary = summarizeHires(hires)
  const cards = [
    { name: 'Total Hires', value: summary.total, icon: BriefcaseBusiness, note: 'Access and checkout records' },
    { name: 'Active Access', value: summary.active, icon: Activity, note: 'Current 30-day bot access' },
    { name: 'Pending', value: summary.pending, icon: Clock3, note: 'Checkouts awaiting Pi confirmation' },
    { name: 'Total Spent', value: formatPi(summary.spentStroops), icon: Wallet, note: 'Confirmed Pi access payments' },
  ]
  return (
    <section className="hire-summary" aria-label="Hire summary">
      {cards.map(({ name, value, icon: Icon, note }) => (
        <div key={name} className="hire-summary-card">
          <div className="hire-summary-heading">
            <p>{name}</p>
            <span className="hire-summary-icon"><Icon size={17} aria-hidden="true" /></span>
          </div>
          <strong>{value}</strong>
          <small>{note}</small>
        </div>
      ))}
    </section>
  )
}

export function ActiveHires({ hires }: { hires: Hire[] }) {
  if (!hires.length) return null

  return (
    <section aria-labelledby="active-jobs-title" className="hire-section">
      <div className="hire-section-heading">
        <h2 id="active-jobs-title">Active access</h2>
        <span className="hire-count">{hires.length} active</span>
      </div>
      <div className="hire-live-grid">
        {hires.map((hire) => (
          <article key={hire.id} className="hire-live-card">
            <div className="hire-live-heading">
              <HireAgent agent={hire.agent} />
              <HireStatusBadge status={hire.status} />
            </div>
            <h3>{hire.task}</h3>
            <p className="hire-current-step">{hire.category}</p>
            <div className="hire-live-meta">
              <strong>{formatPi(hire.amountStroops)}</strong>
              {hire.expiresAt
                ? <time dateTime={hire.expiresAt}>Access until {formatDate(hire.expiresAt)}</time>
                : <time dateTime={hire.startedAt}>Started {relativeStart(hire.startedAt)}</time>}
            </div>
            <div className="hire-card-links">
              <a className="hire-text-link" href={hireHref(hire.id)}>View Hire <ChevronRight size={15} aria-hidden="true" /></a>
              <a className="hire-secondary-link" href={agentHref(hire.agentId)}>
                View Bot <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export function HireList({ hires, emptyMessage = 'No hires match your filters.' }: {
  hires: Hire[]
  emptyMessage?: string
}) {
  return (
    <section aria-labelledby="all-hires-title" className="hire-section">
      <div className="hire-section-heading">
        <h2 id="all-hires-title">All Hires</h2>
        <span className="hire-count" aria-live="polite">{hires.length} {hires.length === 1 ? 'record' : 'records'}</span>
      </div>
      {hires.length === 0 ? (
        <p className="hire-empty" role="status">{emptyMessage}</p>
      ) : (
        <>
          <div className="hire-table-wrap">
            <table className="hire-table">
              <thead>
                <tr>
                  {['Bot', 'Record', 'Category', 'Status', 'Cost', 'Date', 'View'].map((heading) => (
                    <th key={heading} scope="col">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {hires.map((hire) => (
                  <tr key={hire.id}>
                    <td><HireAgent agent={hire.agent} /></td>
                    <td>{hire.task}</td>
                    <td>{hire.category}</td>
                    <td><HireStatusBadge status={hire.status} /></td>
                    <td>{formatPi(hire.amountStroops)}</td>
                    <td><time dateTime={hire.startedAt}>{formatDate(hire.startedAt)}</time></td>
                    <td><a className="hire-text-link" href={hireHref(hire.id)} aria-label={`View hire: ${hire.task}`}>View <ChevronRight size={14} aria-hidden="true" /></a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="hire-mobile-list" aria-label="Hire records">
            {hires.map((hire) => (
              <li key={hire.id}>
                <a className="hire-mobile-card" href={hireHref(hire.id)}>
                  <div className="hire-mobile-card-heading">
                    <HireAgent agent={hire.agent} />
                    <ChevronRight size={18} aria-hidden="true" />
                  </div>
                  <h3 className="hire-mobile-task">{hire.task}</h3>
                  <div className="hire-mobile-meta"><span>{hire.category}</span><strong>{formatPi(hire.amountStroops)}</strong></div>
                  <div className="hire-mobile-meta">
                    <time dateTime={hire.startedAt}>{formatDate(hire.startedAt)}</time>
                    <HireStatusBadge status={hire.status} />
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
