import { useEffect, useState } from 'react'
import { Activity, BriefcaseBusiness, ChevronLeft, ChevronRight, CircleCheck, Timer, Wallet } from 'lucide-react'
import { agentAvatarUrl } from '../../agent-avatar'
import {
  formatCost, formatDate, hireHref, previewHires, relativeStart, summarizeHires,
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
          <span className="hire-summary-icon"><Icon size={18} aria-hidden="true" /></span>
          <p className="hire-summary-label">{name}</p>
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
    <section aria-labelledby="active-jobs-title" className="hire-section hire-live-section">
      <div className="hire-section-heading">
        <h2 id="active-jobs-title">Active jobs</h2>
      </div>
      <div className="hire-live-grid">
        {hires.map((hire) => (
          <article key={hire.id} className="hire-live-card">
            <div className="hire-live-heading">
              <HireAgent agent={hire.agent} />
            </div>
            <h3>{hire.task}</h3>
            {hire.step && <p className="hire-current-step">{hire.step}</p>}
            {hire.status === 'Running' && hire.progress !== undefined && (
              <div className="hire-progress">
                <progress value={hire.progress} max={100} aria-label="Job progress" />
                <span>{hire.progress}%</span>
              </div>
            )}
            <div className="hire-live-footer">
              <time dateTime={hire.startedAt}>
                <Timer size={14} aria-hidden="true" />
                {relativeStart(hire.startedAt)}
              </time>
              <a className="hire-live-details" href={hireHref(hire.id)}>
                See more details <ChevronRight size={14} aria-hidden="true" />
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

const PAGE_SIZE = 10

export function HireList({ hires }: { hires: Hire[] }) {
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [hires])
  const totalPages = Math.max(1, Math.ceil(hires.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const start = (currentPage - 1) * PAGE_SIZE
  const visible = hires.slice(start, start + PAGE_SIZE)

  return (
    <section aria-labelledby="all-hires-title" className="hire-section hire-all-section">
      <div className="hire-section-heading">
        <h2 id="all-hires-title">All Hires</h2>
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
                {visible.map((hire) => (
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
            {visible.map((hire) => (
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
                  </div>
                </a>
              </li>
            ))}
          </ul>
          <nav className="hire-pagination" aria-label="Hire records pages">
            <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1}>
              <ChevronLeft size={15} aria-hidden="true" /> prev
            </button>
            <span aria-live="polite">Showing {visible.length}/{hires.length}</span>
            <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= totalPages}>
              next <ChevronRight size={15} aria-hidden="true" />
            </button>
          </nav>
        </>
      )}
    </section>
  )
}
