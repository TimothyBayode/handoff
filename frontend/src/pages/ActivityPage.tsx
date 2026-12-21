import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Clock3, Download } from 'lucide-react'
import AppShell from '../components/app-shell'
import ActivityAskHandoff from '../components/activity/ask-handoff'
import ActivityTimeline from '../components/activity/activity-timeline'
import ExportDialog from '../components/activity/export-dialog'
import SearchBar from '../components/search-bar'
import { usePopover } from '../components/use-popover'
import {
  activityCounts,
  activityFilters,
  buildActivityEvents,
  filterActivityEvents,
  type ActivityFilter,
  type ActivityPeriod,
} from '../activity/data'
import { useAccountData } from '../purchases'

export default function ActivityPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ActivityFilter>('All')
  const [period, setPeriod] = useState<ActivityPeriod>('Today')
  const filterBar = useRef<HTMLDivElement>(null)
  const filterIndicator = useRef<HTMLSpanElement>(null)
  const [indicatorReady, setIndicatorReady] = useState(false)
  const exporter = usePopover({ dismissOnScroll: false })
  const { hires, devices, catalogue, loading, signedOut, error, hydrated, reload } = useAccountData()
  const events = useMemo(
    () => buildActivityEvents(hires, devices, catalogue),
    [hires, devices, catalogue],
  )
  const filtered = useMemo(
    () => filterActivityEvents(events, filter, period, query),
    [events, filter, period, query],
  )
  const counts = activityCounts(filtered)
  const ready = hydrated && !signedOut && !loading && !error
  const suggestions = useMemo(() => {
    const seen = new Set<string>()
    const items: Array<{ title: string; subtitle: string }> = []
    for (const event of filtered) {
      if (seen.has(event.title)) continue
      seen.add(event.title)
      items.push({ title: event.title, subtitle: `${event.type} · ${event.category}` })
      if (items.length >= 8) break
    }
    return items
  }, [filtered])

  // Slide the active pill under the selected category instead of snapping it.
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
    bar.querySelectorAll('button').forEach(button => observer.observe(button))
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [filter, ready, period])

  return (
    <AppShell
      page="activity"
      search={(
        <SearchBar
          value={query}
          onValueChange={setQuery}
          suggestions={suggestions}
          label="Search activity"
          entityLabel="Event"
          placeholder="Search activity…"
          type="search"
        />
      )}
    >
      {!hydrated || signedOut ? (
        <section className="hire-state" aria-labelledby="activity-signin-title">
          <h2 id="activity-signin-title">Sign in to view your activity</h2>
          <p className="hire-muted">
            Your hire, payment, and device activity appears here after you sign in with Pi.
          </p>
          <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
        </section>
      ) : loading ? (
        <section className="hire-state" role="status" aria-live="polite">
          <h2>Loading your activity…</h2>
          <p className="hire-muted">Checking your Pi account, hire records, and paired devices.</p>
        </section>
      ) : error ? (
        <section className="hire-state" role="alert">
          <h2>Activity could not load</h2>
          <p className="hire-muted">{error}</p>
          <button className="hire-button" type="button" onClick={reload}>Try again</button>
        </section>
      ) : (
        <>
          <div className="hire-page-heading activity-page-heading">
            <div>
              <h1>Activity</h1>
            </div>
            <div className="hire-heading-actions">
              <button
                ref={exporter.trigger}
                className="hire-button"
                type="button"
                aria-haspopup="dialog"
                aria-controls={exporter.id}
                aria-expanded={exporter.open}
                onClick={exporter.toggle}
              >
                <Download size={16} aria-hidden="true" /> Export
              </button>
              <button
                className="hire-button"
                type="button"
                aria-label={`Time period: ${period}. Switch to ${period === 'Today' ? 'All time' : 'Today'}`}
                onClick={() => setPeriod(period === 'Today' ? 'All time' : 'Today')}
              >
                <Clock3 size={16} aria-hidden="true" /> {period}
              </button>
            </div>
          </div>

          <div className="hires-panel activity-panel">
            <div className="activity-counts" aria-label="Activity summary">
              <span><strong>{counts.activities}</strong> Activities</span>
              <span><strong>{counts.hires}</strong> Hires</span>
              <span><strong>{counts.transactions}</strong> Transactions</span>
              <span><strong>{counts.ai}</strong> AI Interactions</span>
            </div>

            <div
              ref={filterBar}
              className={`hire-filters activity-filters${indicatorReady ? ' has-indicator' : ''}`}
              role="group"
              aria-label="Activity category filters"
            >
              <span ref={filterIndicator} className="hire-filter-indicator" aria-hidden="true" />
              {activityFilters.map(option => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={option === filter}
                  onClick={() => setFilter(option)}
                >
                  {option}
                </button>
              ))}
            </div>

            <ActivityTimeline events={filtered} />

            <ActivityAskHandoff
              hires={hires}
              devices={devices}
              events={filtered}
              onFilter={setFilter}
            />
          </div>
        </>
      )}
      <ExportDialog popover={exporter} events={filtered} />
    </AppShell>
  )
}
