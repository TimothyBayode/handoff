import { useRef, useState } from 'react'
import { Download } from 'lucide-react'
import AskRelay from '../components/hires/ask-relay'
import ExportDialog from '../components/hires/export-dialog'
import { ActiveHires, HireList, HireSummary } from '../components/hires/hire-list'
import HiresShell from '../components/hires/hires-shell'
import SearchField from '../components/search-field'
import { filterHires, hireFilters, isLiveHire, previewHires, type HireFilter } from '../hires/data'

export default function MyHiresPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<HireFilter>('All')
  const searchInput = useRef<HTMLInputElement>(null)
  const exportDialog = useRef<HTMLDialogElement>(null)
  const helper = useRef<HTMLDialogElement>(null)
  const filtered = filterHires(previewHires, filter, query)

  function applyShortcut(status: HireFilter) {
    setQuery('')
    setFilter(status)
  }

  return (
    <HiresShell
      onAskRelay={() => helper.current?.showModal()}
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
            className="icon-button export-toggle"
            type="button"
            aria-label="Export hires"
            aria-haspopup="dialog"
            title="Export hires"
            onClick={() => exportDialog.current?.showModal()}
          >
            <Download size={20} aria-hidden="true" />
          </button>
        </div>
      )}
    >
      <div className="hires-panel">
        <header>
          <div className="hire-title-row">
            <h1>My Hires</h1>
            <span className="hire-preview-label">Preview · Sample data</span>
          </div>
          <p className="hire-muted">Track agent jobs, review results, and see what each hire cost.</p>
        </header>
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
        <AskRelay dialog={helper} onFilter={applyShortcut} />
      </div>
      <ExportDialog dialog={exportDialog} hires={filtered} />
    </HiresShell>
  )
}
