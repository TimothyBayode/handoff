import { useLayoutEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import AppShell from '../components/app-shell'
import ExportDialog from '../components/hires/export-dialog'
import { ActiveHires, HireList, HireSummary } from '../components/hires/hire-list'
import SearchBar from '../components/search-bar'
import { usePopover } from '../components/use-popover'
import { filterHires, hireFilters, isLiveHire, previewHires, type HireFilter } from '../hires/data'

export default function MyHiresPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<HireFilter>('All')
  const filterBar = useRef<HTMLDivElement>(null)
  const filterIndicator = useRef<HTMLSpanElement>(null)
  const [indicatorReady, setIndicatorReady] = useState(false)
  const exporter = usePopover({ dismissOnScroll: false })
  const filtered = filterHires(previewHires, filter, query)
  const liveHires = filtered.filter(isLiveHire)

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
  }, [filter])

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
          placeholder="Search agents, capabilities, protocols"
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
      <HireSummary hires={previewHires} />
      <div className="hires-panel">
        <ActiveHires hires={liveHires} />
      </div>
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
        <HireList hires={filtered} />
      </div>
      <ExportDialog popover={exporter} hires={filtered} />
    </AppShell>
  )
}
