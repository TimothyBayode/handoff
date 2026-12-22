import { useMemo } from 'react'
import { ArrowLeft, ArrowUpRight, Clock3 } from 'lucide-react'
import AppShell from '../components/app-shell'
import { HireAgent } from '../components/hires/hire-list'
import TransactionStatusBadge from '../components/transactions/transaction-status'
import { TransactionAmount } from '../components/transactions/transaction-table'
import { formatDateAndTime, hireHref } from '../hires/data'
import {
  buildTransactions,
  shortTransactionHash,
  transactionExplorerHref,
} from '../transactions/data'
import { useAccountData } from '../purchases'

export default function TransactionDetailPage({ transactionId }: { transactionId: string | null }) {
  const { hires, loading, signedOut, error, hydrated, reload } = useAccountData()
  const transactions = useMemo(() => buildTransactions(hires), [hires])
  const transaction = transactionId
    ? transactions.find(item => item.id === transactionId) ?? null
    : null
  const linkedHire = transaction?.linkedHireId
    ? hires.find(hire => hire.id === transaction.linkedHireId) ?? null
    : null

  return (
    <AppShell page="transactions">
      <div className="transaction-detail">
        <a className="hire-back" href="/transactions/">
          <ArrowLeft size={17} aria-hidden="true" /> Transactions
        </a>
        {!hydrated || signedOut ? (
          <section className="hire-state" aria-labelledby="transaction-detail-signin-title">
            <h2 id="transaction-detail-signin-title">Sign in to view this transaction</h2>
            <p className="hire-muted">
              Sign in with Pi to see the payment and hire details recorded for this link.
            </p>
            <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
          </section>
        ) : loading ? (
          <section className="hire-state" role="status" aria-live="polite">
            <h2>Loading transaction details…</h2>
            <p className="hire-muted">Checking your Pi account for this payment record.</p>
          </section>
        ) : error ? (
          <section className="hire-state" role="alert">
            <h2>Transaction details could not load</h2>
            <p className="hire-muted">{error}</p>
            <button className="hire-button" type="button" onClick={reload}>Try again</button>
          </section>
        ) : !transaction ? (
          <section className="hire-state" aria-labelledby="transaction-missing-title">
            <h2 id="transaction-missing-title">Transaction not found</h2>
            <p className="hire-muted">
              This transaction is not part of your account, or the link is out of date.
            </p>
            <a className="hire-button" href="/transactions/">Back to Transactions</a>
          </section>
        ) : (
          <>
            <div className="hire-page-heading hire-detail-heading transaction-detail-heading">
              <div>
                <span className="hire-detail-label">{transaction.type}</span>
                <h1>{transaction.description}</h1>
                <div className="transaction-detail-meta">
                  <TransactionStatusBadge status={transaction.status} />
                  <TransactionAmount
                    transaction={transaction}
                    className="transaction-detail-amount"
                  />
                  <span className="transaction-detail-date">
                    <Clock3 size={14} aria-hidden="true" />
                    <time dateTime={transaction.timestamp}>
                      {formatDateAndTime(transaction.timestamp)}
                    </time>
                  </span>
                </div>
              </div>
              <div className="hire-heading-actions">
                {transaction.txid && (
                  <a
                    className="hire-button hire-primary"
                    href={transactionExplorerHref(transaction.txid, transaction.network)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on Explorer <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            <div className="hires-panel hire-detail-panel transaction-detail-panel">
              <section className="hire-detail-card" aria-labelledby="transaction-details-title">
                <h2 id="transaction-details-title">Transaction Details</h2>
                <dl>
                  <div><dt>Type</dt><dd>{transaction.type}</dd></div>
                  <div><dt>Network</dt><dd>{transaction.network}</dd></div>
                  <div><dt>Asset</dt><dd>{transaction.asset}</dd></div>
                  <div>
                    <dt>Amount</dt>
                    <dd><TransactionAmount transaction={transaction} /></dd>
                  </div>
                  <div><dt>From</dt><dd>{transaction.from ?? 'Not recorded'}</dd></div>
                  <div><dt>To</dt><dd>{transaction.to ?? 'Not recorded'}</dd></div>
                  <div>
                    <dt>Transaction hash</dt>
                    <dd>
                      {transaction.txid
                        ? <code title={transaction.txid}>{shortTransactionHash(transaction.txid)}</code>
                        : 'Not recorded yet'}
                    </dd>
                  </div>
                  <div><dt>Block</dt><dd>{transaction.block ?? 'Not recorded'}</dd></div>
                  <div><dt>Gas fee</dt><dd>{transaction.gasFee ?? 'Not recorded'}</dd></div>
                </dl>
                {transaction.failureReason && (
                  <p className="hire-export-error" role="note">{transaction.failureReason}</p>
                )}
                <p className="hire-muted transaction-detail-note">
                  Handoff records your Pi payment status and transaction hash. On-chain addresses,
                  block numbers, and gas fees are not stored in this account.
                </p>
              </section>

              <div className={`hire-detail-grid${linkedHire ? '' : ' transaction-detail-grid-single'}`}>
                {linkedHire && (
                  <section className="hire-detail-card" aria-labelledby="transaction-job-title">
                    <h2 id="transaction-job-title">Linked Job</h2>
                    <dl>
                      <div>
                        <dt>Agent</dt>
                        <dd><HireAgent agent={linkedHire.agent} /></dd>
                      </div>
                      <div><dt>Task</dt><dd>{linkedHire.task}</dd></div>
                      <div><dt>Job ID</dt><dd><code>{linkedHire.id}</code></dd></div>
                      <div>
                        <dt>Started</dt>
                        <dd>
                          <time dateTime={linkedHire.startedAt}>
                            {formatDateAndTime(linkedHire.startedAt)}
                          </time>
                        </dd>
                      </div>
                    </dl>
                    <a
                      className="hire-button transaction-job-link"
                      href={hireHref(linkedHire.id)}
                    >
                      View Hire
                    </a>
                  </section>
                )}

                <section className="hire-detail-card" aria-labelledby="transaction-time-title">
                  <h2 id="transaction-time-title">Time</h2>
                  <dl>
                    <div>
                      <dt>Submitted</dt>
                      <dd>
                        <time dateTime={transaction.submittedAt}>
                          {formatDateAndTime(transaction.submittedAt)}
                        </time>
                      </dd>
                    </div>
                    {transaction.confirmedAt && (
                      <div>
                        <dt>Confirmed</dt>
                        <dd>
                          <time dateTime={transaction.confirmedAt}>
                            {formatDateAndTime(transaction.confirmedAt)}
                          </time>
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
