import { ChevronRight } from 'lucide-react'
import { HireAgent } from '../hires/hire-list'
import { formatDate, formatDateAndTime } from '../../hires/data'
import { navigate } from '../../navigate'
import {
  formatTransactionAmount,
  transactionAmountDirection,
  transactionHref,
  type Transaction,
} from '../../transactions/data'
import TransactionStatusBadge from './transaction-status'

export function TransactionAmount({
  transaction,
  className = '',
}: {
  transaction: Transaction
  className?: string
}) {
  const direction = transactionAmountDirection(transaction.amountStroops)
  const value = formatTransactionAmount(transaction.amountStroops)
  return (
    <span
      className={`transaction-amount transaction-amount--${direction}${className ? ` ${className}` : ''}`}
      data-direction={direction}
    >
      {direction === 'zero'
        ? value
        : (
          <>
            {value}
            <span className="transaction-asset">{transaction.asset}</span>
          </>
        )}
    </span>
  )
}

export default function TransactionTable({ transactions }: { transactions: Transaction[] }) {
  if (!transactions.length) {
    return (
      <p className="hire-empty" role="status">
        No transactions match your filters.
      </p>
    )
  }

  return (
    <>
      <div className="hire-table-wrap transaction-table-wrap">
        <table className="hire-table transaction-table">
          <thead>
            <tr>
              {['Date', 'Type', 'Agent', 'Description', 'Amount', 'Status', 'View'].map(heading => (
                <th key={heading} scope="col">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {transactions.map(transaction => (
              <tr
                key={transaction.id}
                onClick={event => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  ) {
                    return
                  }
                  event.preventDefault()
                  navigate(transactionHref(transaction.id))
                }}
              >
                <td>
                  <time
                    dateTime={transaction.timestamp}
                    title={formatDateAndTime(transaction.timestamp)}
                  >
                    {formatDate(transaction.timestamp)}
                  </time>
                </td>
                <td>{transaction.type}</td>
                <td><HireAgent agent={transaction.agent} /></td>
                <td className="transaction-description">{transaction.description}</td>
                <td><TransactionAmount transaction={transaction} /></td>
                <td><TransactionStatusBadge status={transaction.status} /></td>
                <td>
                  <a
                    className="hire-text-link"
                    href={transactionHref(transaction.id)}
                    aria-label={`View transaction: ${transaction.description}`}
                  >
                    View <ChevronRight size={14} aria-hidden="true" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="hire-mobile-list transaction-mobile-list" aria-label="Transaction records">
        {transactions.map(transaction => (
          <li key={transaction.id}>
            <a className="hire-mobile-card transaction-mobile-card" href={transactionHref(transaction.id)}>
              <div className="hire-mobile-card-heading">
                <HireAgent agent={transaction.agent} />
                <TransactionStatusBadge status={transaction.status} />
              </div>
              <h3 className="hire-mobile-task">{transaction.description}</h3>
              <div className="hire-mobile-meta">
                <span>
                  {transaction.type} ·{' '}
                  <time dateTime={transaction.timestamp}>{formatDate(transaction.timestamp)}</time>
                </span>
                <TransactionAmount transaction={transaction} />
              </div>
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}
