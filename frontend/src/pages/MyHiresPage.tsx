import { useRef, useState } from 'react'
import { Download } from 'lucide-react'
import AskHandoff from '../components/hires/ask-handoff'
import ExportDialog from '../components/hires/export-dialog'
import { ActiveHires, HireList, HireSummary } from '../components/hires/hire-list'
import HiresShell from '../components/hires/hires-shell'
import SearchField from '../components/search-field'
import { usePopover } from '../components/use-popover'
import { filterHires, hireFilters, isLiveHire, previewHires, type HireFilter } from '../hires/data'

export default function MyHiresPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<HireFilter>('All')
  const searchInput = useRef<HTMLInputElement>(null)
  const exporter = usePopover({ dismissOnScroll: false })
  const helper = useRef<HTMLDialogElement>(null)
  const filtered = filterHires(previewHires, filter, query)

  function applyShortcut(status: HireFilter) {
    setQuery('')
    setFilter(status)
  }

  return (
    <HiresShell
      onAskHandoff={() => helper.current?.showModal()}
      searchRow={(
        <div className="search-row">
          <div className="search-box">
            <div className="search-surface">
              <SearchField
                inputRef={searchInput}
                type="search"
                aria-label="Search hires"
                placeholder="Search agents, capabilities, protocols"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
          <button
            ref={exporter.trigger}
            className="icon-button export-toggle"
            type="button"
            aria-label="Export hires"
            aria-haspopup="dialog"
            aria-controls={exporter.id}
            aria-expanded={exporter.open}
            title="Export hires"
            onClick={exporter.toggle}
          >
            <Download size={20} aria-hidden="true" />
          </button>
        </div>
      )}
    >
      <div className="hires-panel">
        <HireSummary hires={previewHires} />
        <div className="hire-filters" role="group" aria-label="Hire status filters">
          {hireFilters.map((status) => (
            <button type="button" key={status} aria-pressed={status === filter} onClick={() => setFilter(status)}>
              {status}
            </button>
          ))}
        </div>
        <ActiveHires hires={filtered.filter(isLiveHire)} />
        <HireList hires={filtered} />
        <AskHandoff dialog={helper} onFilter={applyShortcut} />
      </div>
      <ExportDialog popover={exporter} hires={filtered} />
    </HiresShell>
  )
}
