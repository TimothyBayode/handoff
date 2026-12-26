import { useLayoutEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import AppShell from '../components/app-shell'
import DevicePairing from '../components/hires/device-pairing'
import ExportDialog from '../components/hires/export-dialog'
import { ActiveHires, HireList, HireSummary } from '../components/hires/hire-list'
import SearchBar from '../components/search-bar'
import { usePopover } from '../components/use-popover'
import { filterHires, hireFilters, isLiveHire, type HireFilter } from '../hires/data'
import { useAccountData } from '../purchases'

export default function MyHiresPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<HireFilter>('All')
  const filterBar = useRef<HTMLDivElement>(null)
  const filterIndicator = useRef<HTMLSpanElement>(null)
  const [indicatorReady, setIndicatorReady] = useState(false)
  const exporter = usePopover({ dismissOnScroll: false })
  const { hires, devices, catalogue, loading, signedOut, error, hydrated, reload } = useAccountData()
  const filtered = filterHires(hires, filter, query)
  const liveHires = filtered.filter(isLiveHire)
  const ready = hydrated && !signedOut && !loading && !error

  // Slide the active pill under the selected status instead of snapping it.
  useLayoutEffect(() => {
    const bar = filterBar.current
    const indicator = filterIndicator.current
    if (!bar || !indicator) return
    let frame = 0

    function position() {
      const active = bar?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
      if (!bar || !indicator || !active) return
      const barRect = bar.getBoundingClientRect()
      const rect = active.getBoundingClientRect()
      indicator.style.width = `${rect.width}px`
      indicator.style.height = `${rect.height}px`
      indicator.style.transform = `translate(${rect.left - barRect.left}px, ${rect.top - barRect.top}px)`
    }

    position()
    setIndicatorReady(true)
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(position)
    })
    observer.observe(bar)
    bar.querySelectorAll('button').forEach((button) => observer.observe(button))
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [filter, ready])

  return (
    <AppShell
      page="hires"
      search={(
        <SearchBar
          value={query}
          onValueChange={setQuery}
          suggestions={filtered.map((hire) => ({
            title: hire.task,
            subtitle: `${hire.agent} · ${hire.category}`,
          }))}
          label="Search hires"
          entityLabel="Hire"
          placeholder="Search your bots, records, or status"
          type="search"
          action={(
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
          )}
        />
      )}
    >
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
          {liveHires.length > 0 && (
            <div className="hires-panel">
              <ActiveHires hires={liveHires} />
            </div>
          )}
          <div className="hires-panel hires-list-panel">
            <div
              ref={filterBar}
              className={`hire-filters${indicatorReady ? ' has-indicator' : ''}`}
              role="group"
              aria-label="Hire status filters"
            >
              <span ref={filterIndicator} className="hire-filter-indicator" aria-hidden="true" />
              {hireFilters.map((status) => (
                <button type="button" key={status} aria-pressed={status === filter} onClick={() => setFilter(status)}>
                  {status}
                </button>
              ))}
            </div>
            <HireList
              hires={filtered}
              emptyMessage={hires.length
                ? 'No hires match your filters.'
                : 'You have not hired a hosted bot yet. Browse the marketplace to get 30-day access.'}
            />
          </div>
          <DevicePairing hires={hires} devices={devices} catalogue={catalogue} onChanged={reload} />
        </>
      )}
      <ExportDialog popover={exporter} hires={filtered} />
    </AppShell>
  )
}
