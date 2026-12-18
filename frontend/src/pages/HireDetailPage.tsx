import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { HireAgent, HireStatusBadge } from '../components/hires/hire-list'
import HiresShell from '../components/hires/hires-shell'
import { agentHref, formatDateAndTime, formatPi } from '../hires/data'
import { useAccountData } from '../purchases'

export default function HireDetailPage({ hireId }: { hireId: string | null }) {
  const { hires, loading, signedOut, error, hydrated, reload } = useAccountData()
  const hire = hireId ? hires.find(item => item.id === hireId) ?? null : null

  return (
    <HiresShell>
      <a className="hire-back" href="/hires/"><ArrowLeft size={17} aria-hidden="true" /> My Hires</a>
      {!hydrated || signedOut ? (
        <section className="hire-state" aria-labelledby="hire-signin-title">
          <h2 id="hire-signin-title">Sign in to view this hire</h2>
          <p className="hire-muted">Sign in with Pi to see the access and payment details recorded for this hire.</p>
          <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
        </section>
      ) : loading ? (
        <section className="hire-state" role="status" aria-live="polite">
          <h2>Loading hire details…</h2>
          <p className="hire-muted">Checking your Pi account for this record.</p>
        </section>
      ) : error ? (
        <section className="hire-state" role="alert">
          <h2>Hire details could not load</h2>
          <p className="hire-muted">{error}</p>
          <button className="hire-button" type="button" onClick={reload}>Try again</button>
        </section>
      ) : !hire ? (
        <section className="hire-state" aria-labelledby="hire-missing-title">
          <h2 id="hire-missing-title">Hire not found</h2>
          <p className="hire-muted">This hire record is not part of your account, or the link is out of date.</p>
          <a className="hire-button" href="/hires/">Back to My Hires</a>
        </section>
      ) : (
        <>
          <div className="hire-page-heading hire-detail-heading">
            <div>
              <span className="hire-detail-label">{hire.kind === 'access' ? 'Bot access' : 'Pi checkout'}</span>
              <h1>{hire.task}</h1>
              <div className="hire-detail-agent"><HireAgent agent={hire.agent} /><HireStatusBadge status={hire.status} /></div>
            </div>
            <div className="hire-heading-actions">
              <a className="hire-button" href={agentHref(hire.agentId)}>View Bot <ArrowUpRight size={16} aria-hidden="true" /></a>
              <a className="hire-button hire-primary" href={agentHref(hire.agentId)}>
                {hire.kind === 'access' ? 'Hire Again' : 'Open Bot'} <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="hires-panel hire-detail-panel">
            <div className="hire-detail-grid">
              <section className="hire-detail-card" aria-labelledby="hire-job-title">
                <h2 id="hire-job-title">{hire.kind === 'access' ? 'Access details' : 'Checkout details'}</h2>
                <dl>
                  <div><dt>Bot</dt><dd>{hire.agent}</dd></div>
                  <div><dt>Category</dt><dd>{hire.category}</dd></div>
                  <div><dt>Status</dt><dd>{hire.status}</dd></div>
                  <div><dt>Started</dt><dd><time dateTime={hire.startedAt}>{formatDateAndTime(hire.startedAt)}</time></dd></div>
                  {hire.expiresAt && (
                    <div><dt>Expires</dt><dd><time dateTime={hire.expiresAt}>{formatDateAndTime(hire.expiresAt)}</time></dd></div>
                  )}
                  {hire.completedAt && (
                    <div><dt>Payment completed</dt><dd><time dateTime={hire.completedAt}>{formatDateAndTime(hire.completedAt)}</time></dd></div>
                  )}
                  {hire.state && <div><dt>Checkout state</dt><dd>{hire.state}</dd></div>}
                </dl>
              </section>
              <section className="hire-detail-card" aria-labelledby="hire-payment-title">
                <h2 id="hire-payment-title">Payment</h2>
                <dl>
                  <div><dt>Amount</dt><dd>{formatPi(hire.amountStroops)}</dd></div>
                  <div><dt>Network</dt><dd>{hire.network}</dd></div>
                  <div><dt>Memo</dt><dd>{hire.memo ?? '—'}</dd></div>
                  <div><dt>Transaction hash</dt><dd>{hire.txid ? <code>{hire.txid}</code> : 'Not recorded yet'}</dd></div>
                </dl>
              </section>
            </div>
          </div>
        </>
      )}
    </HiresShell>
  )
}
