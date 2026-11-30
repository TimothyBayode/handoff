import { Activity, ArrowUpRight, BriefcaseBusiness, ChevronRight, CircleCheck, Wallet } from 'lucide-react'
import { agentAvatarUrl } from '../../agent-avatar'
import {
  formatCost, formatDate, hireHref, previewHires, relativeStart, summarizeHires, transactionHref,
  type Hire, type HireStatus,
} from '../../hires/data'

const thumbnails = new Map(
  [...new Set(previewHires.map((hire) => hire.agent))].map((agent) => [agent, agentAvatarUrl(agent)]),
)

export function HireAgent({ agent }: { agent: Hire['agent'] }) {
  return (
    <span className="hire-agent">
      <img src={thumbnails.get(agent)} alt="" width={38} height={38} />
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
    { name: 'Total Hires', value: summary.total, icon: BriefcaseBusiness, note: 'All preview records' },
    { name: 'Active Jobs', value: summary.live, icon: Activity, note: 'Jobs still in progress' },
    { name: 'Completed', value: summary.completed, icon: CircleCheck, note: 'Jobs with finished results' },
    { name: 'Total Spent', value: formatCost(summary.spentCents), icon: Wallet, note: 'Confirmed sample payments' },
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
        <h2 id="active-jobs-title">Active jobs</h2>
        <span className="hire-count">{hires.length} live</span>
      </div>
      <div className="hire-live-grid">
        {hires.map((hire) => (
          <article key={hire.id} className="hire-live-card">
            <div className="hire-live-heading">
              <HireAgent agent={hire.agent} />
              <HireStatusBadge status={hire.status} />
            </div>
            <h3>{hire.task}</h3>
            {hire.step && <p className="hire-current-step">{hire.step}</p>}
            {hire.status === 'Running' && hire.progress !== undefined && (
              <div className="hire-progress">
                <progress value={hire.progress} max={100} aria-label="Job progress" />
                <span>{hire.progress}%</span>
              </div>
            )}
            <div className="hire-live-meta">
              <strong>{formatCost(hire.costCents)}</strong>
              <time dateTime={hire.startedAt}>Started {relativeStart(hire.startedAt)}</time>
            </div>
            <div className="hire-card-links">
              <a className="hire-text-link" href={hireHref(hire.id)}>View Job <ChevronRight size={15} aria-hidden="true" /></a>
              {hire.payment && (
                <a className="hire-secondary-link" href={transactionHref(hire.payment.hash)} target="_blank" rel="noopener noreferrer">
                  View Transaction <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export function HireList({ hires }: { hires: Hire[] }) {
  return (
    <section aria-labelledby="all-hires-title" className="hire-section">
      <div className="hire-section-heading">
        <h2 id="all-hires-title">All Hires</h2>
        <span className="hire-count" aria-live="polite">{hires.length} {hires.length === 1 ? 'record' : 'records'}</span>
      </div>
      {hires.length === 0 ? (
        <p className="hire-empty" role="status">No hires match your filters.</p>
      ) : (
        <>
          <div className="hire-table-wrap">
            <table className="hire-table">
              <thead>
                <tr>
                  {['Agent', 'Task', 'Category', 'Status', 'Cost', 'Date', 'View'].map((heading) => (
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
                    <td>{formatCost(hire.costCents)}</td>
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
                  <div className="hire-mobile-meta"><span>{hire.category}</span><strong>{formatCost(hire.costCents)}</strong></div>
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
