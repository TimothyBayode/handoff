import { exportTable, type TableExportFormat } from '../export/table.ts'
import type { ActivityEvent } from './data'

export type ActivityExportFormat = TableExportFormat

export function activityExportRows(events: ActivityEvent[]) {
  return [
    ['Type', 'Category', 'Activity', 'Details', 'Time', 'Transaction'],
    ...events.map(event => [
      event.type,
      event.category,
      event.title,
      event.description,
      `${event.dateGroup}, ${event.time}`,
      event.transactionHash ?? '',
    ]),
  ]
}

export async function exportActivity(format: ActivityExportFormat, events: ActivityEvent[]) {
  await exportTable(format, {
    rows: activityExportRows(events),
    title: 'Activity',
    note: `Handoff activity · ${new Date().toISOString().slice(0, 10)} · ${events.length} ${events.length === 1 ? 'event' : 'events'}`,
    filename: 'handoff-activity',
    sheetName: 'Activity',
  })
}
