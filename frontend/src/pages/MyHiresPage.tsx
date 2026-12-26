import { useRef, useState } from 'react'
import { Download } from 'lucide-react'
import AskHandoff from '../components/hires/ask-handoff'
import DevicePairing from '../components/hires/device-pairing'
import ExportDialog from '../components/hires/export-dialog'
import { ActiveHires, HireList, HireSummary } from '../components/hires/hire-list'
import HiresShell from '../components/hires/hires-shell'
import SearchField from '../components/search-field'
import { usePopover } from '../components/use-popover'
import { filterHires, hireFilters, isLiveHire, type HireFilter } from '../hires/data'
import { useAccountData } from '../purchases'

export default function MyHiresPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<HireFilter>('All')
  const searchInput = useRef<HTMLInputElement>(null)
  const exporter = usePopover({ dismissOnScroll: false })
  const helper = useRef<HTMLDialogElement>(null)
  const { hires, devices, catalogue, loading, signedOut, error, hydrated, reload } = useAccountData()
  const filtered = filterHires(hires, filter, query)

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
                placeholder="Search your bots, records, or status"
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
        {!hydrated || signedOut ? (
          <section className="hire-state" aria-labelledby="hires-signin-title">
            <h2 id="hires-signin-title">Sign in to view your hires</h2>
            <p className="hire-muted">
              Your active bot access, pending checkout records, and Pi transaction details appear here after you sign in with Pi.
            </p>
            <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
          </section>
        ) : loading ? (
          <section className="hire-state" role="status" aria-live="polite">
            <h2>Loading your hires…</h2>
            <p className="hire-muted">Checking your Pi account and hosted bot records.</p>
          </section>
        ) : error ? (
          <section className="hire-state" role="alert">
            <h2>Hire records could not load</h2>
            <p className="hire-muted">{error}</p>
            <button className="hire-button" type="button" onClick={reload}>Try again</button>
          </section>
        ) : (
          <>
            <HireSummary hires={hires} />
            <p className="hire-compare-note">
              <a className="hire-text-link" href="/sample/">Compare hosted bots on the same sample brief</a>
            </p>
            <div className="hire-filters" role="group" aria-label="Hire status filters">
              {hireFilters.map((status) => (
                <button type="button" key={status} aria-pressed={status === filter} onClick={() => setFilter(status)}>
                  {status}
                </button>
              ))}
            </div>
            <ActiveHires hires={filtered.filter(isLiveHire)} />
            <HireList
              hires={filtered}
              emptyMessage={hires.length
                ? 'No hires match your filters.'
                : 'You have not hired a hosted bot yet. Browse the marketplace to get 30-day access.'}
            />
            <DevicePairing hires={hires} devices={devices} catalogue={catalogue} onChanged={reload} />
            <AskHandoff dialog={helper} onFilter={applyShortcut} hires={hires} />
          </>
        )}
      </div>
      <ExportDialog popover={exporter} hires={filtered} />
    </HiresShell>
  )
}
