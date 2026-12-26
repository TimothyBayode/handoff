import { CircleDollarSign, Clock3, CreditCard, ReceiptText } from 'lucide-react'
import { formatStroops } from '../../hires/data'
import { transactionSummary, type Transaction } from '../../transactions/data'

export default function TransactionSummary({ transactions }: { transactions: Transaction[] }) {
  const summary = transactionSummary(transactions)
  const cards = [
    {
      name: 'Total Volume',
      value: `${formatStroops(summary.totalVolumeStroops)} Pi`,
      icon: CircleDollarSign,
      note: 'Absolute value of all transactions',
    },
    {
      name: 'Total Spent',
      value: `${formatStroops(summary.totalSpentStroops)} Pi`,
      icon: CreditCard,
      note: 'Outgoing Pi payments and hires',
    },
    {
      name: 'Pending',
      value: `${formatStroops(summary.pendingStroops)} Pi`,
      icon: Clock3,
      note: 'Payments awaiting confirmation',
    },
    {
      name: 'Transactions',
      value: summary.count,
      icon: ReceiptText,
      note: 'Payment and hire records',
    },
  ]

  return (
    <section className="hire-summary transaction-summary" aria-label="Transaction summary">
      {cards.map(({ name, value, icon: Icon, note }) => (
        <div key={name} className="hire-summary-card transaction-summary-card">
          <span className="hire-summary-icon"><Icon size={18} aria-hidden="true" /></span>
          <p className="hire-summary-label">{name}</p>
          <strong>{value}</strong>
          <small>{note}</small>
        </div>
      ))}
    </section>
  )
}
