import type { TransactionStatus } from '../../transactions/data'

export default function TransactionStatusBadge({ status }: { status: TransactionStatus }) {
  return (
    <span
      className="transaction-status"
      data-status={status.toLowerCase().replaceAll(' ', '-')}
    >
      <span aria-hidden="true" /> {status}
    </span>
  )
}
