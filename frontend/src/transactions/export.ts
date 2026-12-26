import { exportTable, type TableExportFormat } from '../export/table.ts'
import { formatDate } from '../hires/data.ts'
import {
  formatTransactionAmountValue,
  type Transaction,
} from './data.ts'

export type TransactionExportFormat = TableExportFormat

export function transactionExportRows(transactions: Transaction[]) {
  return [
    ['Date', 'Type', 'Agent', 'Description', 'Amount', 'Asset', 'Network', 'Status', 'Transaction'],
    ...transactions.map(transaction => [
      formatDate(transaction.timestamp),
      transaction.type,
      transaction.agent,
      transaction.description,
      formatTransactionAmountValue(transaction.amountStroops),
      transaction.asset,
      transaction.network,
      transaction.status,
      transaction.txid ?? '',
    ]),
  ]
}

export async function exportTransactions(
  format: TransactionExportFormat,
  transactions: Transaction[],
) {
  await exportTable(format, {
    rows: transactionExportRows(transactions),
    title: 'Transactions',
    note: `Handoff transactions · ${new Date().toISOString().slice(0, 10)} · ${transactions.length} ${transactions.length === 1 ? 'transaction' : 'transactions'}`,
    filename: 'handoff-transactions',
    sheetName: 'Transactions',
  })
}
