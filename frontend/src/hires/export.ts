import { exportTable, type TableExportFormat } from '../export/table'
import { formatDate, formatStroops, type Hire } from './data'

export type HireExportFormat = TableExportFormat

function exportRows(hires: Hire[]) {
  return [
    ['Bot', 'Record', 'Category', 'Status', 'Cost (Pi)', 'Network', 'Date', 'Expires', 'Transaction hash'],
    ...hires.map((hire) => [
      hire.agent,
      hire.task,
      hire.category,
      hire.status,
      formatStroops(hire.amountStroops),
      hire.network,
      formatDate(hire.startedAt),
      hire.expiresAt ? formatDate(hire.expiresAt) : '',
      hire.txid ?? '',
    ]),
  ]
}

export async function exportHires(format: HireExportFormat, hires: Hire[]) {
  await exportTable(format, {
    rows: exportRows(hires),
    title: 'My Hires',
    note: `Handoff account records · ${new Date().toISOString().slice(0, 10)} · Costs in Pi`,
    filename: 'handoff-hires',
    sheetName: 'My Hires',
    numberColumns: [4],
  })
}
