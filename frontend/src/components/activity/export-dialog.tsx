import { useId, useState } from 'react'
import { FileSpreadsheet, FileText, Printer, X } from 'lucide-react'
import type { ActivityEvent } from '../../activity/data'
import { exportActivity, type ActivityExportFormat } from '../../activity/export'
import type { usePopover } from '../use-popover'

const formats = [
  { id: 'csv', label: 'CSV', description: 'Download a comma-separated file', icon: FileText },
  { id: 'xlsx', label: 'Excel (.xlsx)', description: 'Download an Excel workbook', icon: FileSpreadsheet },
  { id: 'pdf', label: 'Print / Save as PDF', description: 'Open a print-ready copy', icon: Printer },
] as const

export default function ExportDialog({
  popover,
  events,
}: {
  popover: ReturnType<typeof usePopover>
  events: ActivityEvent[]
}) {
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleExport(format: ActivityExportFormat) {
    setBusy(true)
    setError('')
    try {
      await exportActivity(format, events)
      popover.close()
    } catch (failure) {
      setError(format === 'pdf' && failure instanceof Error ? failure.message : 'The export could not be created. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      ref={popover.panel}
      id={popover.id}
      className="popover export-popover"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      hidden={popover.style === null}
      style={popover.style ?? undefined}
    >
      <div className="hires-dialog-heading">
        <h2 id={titleId}>Export activity</h2>
        <button
          className="collapse-button"
          type="button"
          aria-label="Close export choices"
          onClick={popover.close}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="hire-muted">
        {events.length === 0
          ? 'No matching activity to export.'
          : `Export ${events.length} ${events.length === 1 ? 'activity event' : 'activity events'} from the current filters.`}
      </p>
      <div className="hire-export-options">
        {formats.map(({ id, label, description, icon: Icon }) => (
          <button disabled={busy || !events.length} type="button" key={id} onClick={() => void handleExport(id)}>
            <Icon size={20} aria-hidden="true" />
            <span><strong>{label}</strong><small>{description}</small></span>
          </button>
        ))}
      </div>
      {error && <p className="hire-export-error" role="alert">{error}</p>}
    </section>
  )
}
