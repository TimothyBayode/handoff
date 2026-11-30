import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { HireAgent, HireStatusBadge } from '../components/hires/hire-list'
import HiresShell from '../components/hires/hires-shell'
import {
  agentHref, agentPerformance, executionTime, formatCost, formatDateAndTime, previewNetwork, transactionHref,
  type Hire,
} from '../hires/data'

export default function HireDetailPage({ hire }: { hire: Hire }) {
  const performance = agentPerformance(hire.agent)
  return (
    <HiresShell>
      <a className="hire-back" href="/hires/"><ArrowLeft size={17} aria-hidden="true" /> My Hires</a>
      <div className="hire-page-heading hire-detail-heading">
        <div>
          <span className="hire-preview-label">Preview · Sample job</span>
          <h1>{hire.task}</h1>
          <div className="hire-detail-agent"><HireAgent agent={hire.agent} /><HireStatusBadge status={hire.status} /></div>
        </div>
        <div className="hire-heading-actions">
          <a className="hire-button" href={agentHref(hire.agent)}>View Agent <ArrowUpRight size={16} aria-hidden="true" /></a>
          <a className="hire-button hire-primary" href={agentHref(hire.agent)}>Hire Again <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
      </div>

      <div className="hires-panel hire-detail-panel">
        {(hire.result || hire.output) && (
          <section className="hire-detail-card" aria-labelledby="hire-result-title">
            <h2 id="hire-result-title">Results</h2>
            {hire.result && <p>{hire.result}</p>}
            {hire.output && <><h3>Agent output</h3><pre>{hire.output}</pre></>}
          </section>
        )}
        <div className="hire-detail-grid">
          <section className="hire-detail-card" aria-labelledby="hire-job-title">
            <h2 id="hire-job-title">Job details</h2>
            <dl>
              <div><dt>Category</dt><dd>{hire.category}</dd></div>
              <div><dt>Started</dt><dd><time dateTime={hire.startedAt}>{formatDateAndTime(hire.startedAt)}</time></dd></div>
              <div><dt>Completed</dt><dd>{hire.completedAt ? <time dateTime={hire.completedAt}>{formatDateAndTime(hire.completedAt)}</time> : '—'}</dd></div>
              <div><dt>Execution time</dt><dd>{executionTime(hire)}</dd></div>
              <div><dt>Cost</dt><dd>{formatCost(hire.costCents)}</dd></div>
              {hire.step && <div><dt>Current step</dt><dd>{hire.step}</dd></div>}
            </dl>
          </section>
          <section className="hire-detail-card" aria-labelledby="hire-payment-title">
            <h2 id="hire-payment-title">Transaction</h2>
            <dl>
              <div><dt>Status</dt><dd>{hire.payment?.status ?? 'No payment recorded'}</dd></div>
              <div><dt>Network</dt><dd>{hire.payment ? previewNetwork : '—'}</dd></div>
              <div><dt>Transaction hash</dt><dd>{hire.payment ? <code>{hire.payment.hash}</code> : '—'}</dd></div>
            </dl>
            {hire.payment && (
              <a className="hire-text-link" href={transactionHref(hire.payment.hash)} target="_blank" rel="noopener noreferrer">
                View on BscScan <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            )}
          </section>
        </div>
        <section className="hire-detail-card" aria-labelledby="hire-performance-title">
          <h2 id="hire-performance-title">Agent performance</h2>
          <dl className="hire-performance">
            <div><dt>Success rate</dt><dd>{performance.successRate}%</dd></div>
            <div><dt>Average response time</dt><dd>{performance.responseSeconds}s</dd></div>
            <div><dt>Reputation</dt><dd>{performance.reputation.toFixed(2)} / 5</dd></div>
          </dl>
        </section>
      </div>
    </HiresShell>
  )
}
