import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Download, Funnel } from 'lucide-react'
import AppShell from '../components/app-shell'
import ExportDialog from '../components/transactions/export-dialog'
import DateRangePicker from '../components/transactions/date-range-picker'
import TransactionSummary from '../components/transactions/transaction-summary'
import TransactionTable from '../components/transactions/transaction-table'
import SearchBar from '../components/search-bar'
import { usePopover } from '../components/use-popover'
import { isMobileViewport, subscribeToMobileViewport } from '../viewport'
import {
  ALL_ASSETS,
  ALL_NETWORKS,
  buildTransactions,
  dateFromKey,
  dateKeyFromDate,
  filterTransactions,
  transactionFilters,
  transactionPeriods,
  type TransactionDateRange,
  type TransactionFilter,
  type TransactionPeriod,
} from '../transactions/data'
import { useAccountData } from '../purchases'

const rangeLabelFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

function formatRange(range: TransactionDateRange) {
  const start = dateFromKey(range.start)
  const end = dateFromKey(range.end)
  return `${start ? rangeLabelFormat.format(start) : range.start} – ${end ? rangeLabelFormat.format(end) : range.end}`
}

export default function TransactionsPage() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TransactionFilter>('All')
  const [network, setNetwork] = useState(ALL_NETWORKS)
  const [asset, setAsset] = useState(ALL_ASSETS)
  const [period, setPeriod] = useState<TransactionPeriod>('All time')
  const [customRange, setCustomRange] = useState<TransactionDateRange | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [mobile, setMobile] = useState(false)
  const previousPeriod = useRef<TransactionPeriod>('All time')
  const filterBar = useRef<HTMLDivElement>(null)
  const filterIndicator = useRef<HTMLSpanElement>(null)
  const [indicatorReady, setIndicatorReady] = useState(false)
  const filterMenu = usePopover({ anchorToTrigger: true, dismissOnScroll: false })
  const exporter = usePopover({ dismissOnScroll: false })
  const { hires, loading, signedOut, error, hydrated, reload } = useAccountData()
  const transactions = useMemo(() => buildTransactions(hires), [hires])
  const filtered = useMemo(
    () => filterTransactions(transactions, {
      filter,
      network,
      asset,
      period,
      range: customRange,
      query,
    }),
    [transactions, filter, network, asset, period, customRange, query],
  )
  const ready = hydrated && !signedOut && !loading && !error
  const networks = useMemo(
    () => [...new Set(transactions.map(transaction => transaction.network))].sort(),
    [transactions],
  )
  const assets = useMemo(
    () => [...new Set(transactions.map(transaction => transaction.asset))].sort(),
    [transactions],
  )
  const suggestions = useMemo(() => {
    const seen = new Set<string>()
    const items: Array<{ title: string; subtitle: string }> = []
    for (const transaction of filtered) {
      if (seen.has(transaction.description)) continue
      seen.add(transaction.description)
      items.push({
        title: transaction.description,
        subtitle: `${transaction.type} · ${transaction.status}`,
      })
      if (items.length >= 8) break
    }
    return items
  }, [filtered])

  useEffect(() => {
    const update = () => setMobile(isMobileViewport())
    update()
    return subscribeToMobileViewport(update)
  }, [])

  useEffect(() => {
    if (!mobile && filterMenu.open) filterMenu.close()
  }, [mobile, filterMenu.open, filterMenu.close])

  // Slide the active pill under the selected transaction type.
  useLayoutEffect(() => {
    const bar = filterBar.current
    const indicator = filterIndicator.current
    if (!bar || !indicator || !bar.getClientRects().length) return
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
  }, [filter, ready, mobile, filterMenu.open])

  const typeFilterControls = (
    <>
      <span ref={filterIndicator} className="hire-filter-indicator" aria-hidden="true" />
      {transactionFilters.map(option => (
        <button
          type="button"
          key={option}
          aria-pressed={option === filter}
          onClick={() => {
            setFilter(option)
            if (mobile) filterMenu.close()
          }}
        >
          {option}
        </button>
      ))}
    </>
  )

  function handlePeriodChange(next: TransactionPeriod) {
    if (next === 'Custom') {
      if (period !== 'Custom') previousPeriod.current = period
      setPeriod('Custom')
      setPickerOpen(true)
      return
    }
    setPeriod(next)
    setCustomRange(null)
    setPickerOpen(false)
  }

  function closePicker() {
    setPickerOpen(false)
    if (!customRange) setPeriod(previousPeriod.current)
  }

  return (
    <AppShell
      page="transactions"
      search={(
        <SearchBar
          value={query}
          onValueChange={setQuery}
          suggestions={suggestions}
          label="Search transactions"
          entityLabel="Transaction"
          placeholder="Search transactions…"
          type="search"
          action={(
            <>
              <button
                ref={filterMenu.trigger}
                type="button"
                className="icon-button transaction-filter-toggle"
                aria-label={filterMenu.open ? 'Hide transaction filters' : 'Show transaction filters'}
                aria-haspopup="dialog"
                aria-controls={filterMenu.id}
                aria-expanded={filterMenu.open}
                title={filterMenu.open ? 'Hide filters' : 'Show filters'}
                onClick={filterMenu.toggle}
              >
                <Funnel size={18} aria-hidden="true" />
              </button>
              <button
                ref={exporter.trigger}
                className="icon-button export-toggle"
                type="button"
                aria-label="Export transactions"
                aria-haspopup="dialog"
                aria-controls={exporter.id}
                aria-expanded={exporter.open}
                title="Export transactions"
                onClick={exporter.toggle}
              >
                <Download size={20} aria-hidden="true" />
              </button>
            </>
          )}
        />
      )}
    >
      {!hydrated || signedOut ? (
        <section className="hire-state" aria-labelledby="transactions-signin-title">
          <h2 id="transactions-signin-title">Sign in to view your transactions</h2>
          <p className="hire-muted">
            Your Pi payments, transaction hashes, and linked hire records appear here after you sign in with Pi.
          </p>
          <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
        </section>
      ) : loading ? (
        <section className="hire-state" role="status" aria-live="polite">
          <h2>Loading your transactions…</h2>
          <p className="hire-muted">Checking your Pi account and payment records.</p>
        </section>
      ) : error ? (
        <section className="hire-state" role="alert">
          <h2>Transactions could not load</h2>
          <p className="hire-muted">{error}</p>
          <button className="hire-button" type="button" onClick={reload}>Try again</button>
        </section>
      ) : (
        <>
          <div className="hires-panel transaction-panel">
            <div className="transaction-overview">
              <div className="transaction-panel-heading">
                <h1>Transactions</h1>
                <p className="hire-muted">
                  Track payments, blockchain transactions, and on-chain activity.
                </p>
              </div>

              <TransactionSummary transactions={transactions} />
            </div>

            <div className="transaction-records">
              {mobile ? (
              filterMenu.style && (
                <section
                  ref={filterMenu.panel}
                  id={filterMenu.id}
                  className="popover transaction-filters-popover"
                  role="dialog"
                  aria-label="Transaction type filters"
                  tabIndex={-1}
                  style={filterMenu.style}
                >
                  <div
                    ref={filterBar}
                    className={`hire-filters transaction-filters${indicatorReady ? ' has-indicator' : ''}`}
                    role="group"
                    aria-label="Transaction type filters"
                  >
                    {typeFilterControls}
                  </div>
                </section>
              )
            ) : (
              <div
                ref={filterBar}
                className={`hire-filters transaction-filters${indicatorReady ? ' has-indicator' : ''}`}
                role="group"
                aria-label="Transaction type filters"
              >
                {typeFilterControls}
              </div>
            )}

            <div className="transaction-controls" role="group" aria-label="Transaction filters">
              <label className="transaction-control">
                <span className="transaction-control-label">Network</span>
                <span className="transaction-select">
                  <select value={network} onChange={event => setNetwork(event.target.value)}>
                    <option value={ALL_NETWORKS}>{ALL_NETWORKS}</option>
                    {networks.map(option => <option key={option} value={option}>{option}</option>)}
                  </select>
                  <ChevronDown className="transaction-select-chevron" size={16} aria-hidden="true" />
                </span>
              </label>
              <label className="transaction-control">
                <span className="transaction-control-label">Asset</span>
                <span className="transaction-select">
                  <select value={asset} onChange={event => setAsset(event.target.value)}>
                    <option value={ALL_ASSETS}>{ALL_ASSETS}</option>
                    {assets.map(option => <option key={option} value={option}>{option}</option>)}
                  </select>
                  <ChevronDown className="transaction-select-chevron" size={16} aria-hidden="true" />
                </span>
              </label>
              <label className="transaction-control">
                <span className="transaction-control-label">Period</span>
                <span className="transaction-select">
                  <select
                    value={period}
                    onChange={event => handlePeriodChange(event.target.value as TransactionPeriod)}
                  >
                    {transactionPeriods.map(option => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  <ChevronDown className="transaction-select-chevron" size={16} aria-hidden="true" />
                </span>
              </label>
              {period === 'Custom' && customRange && (
                <button
                  className="transaction-range-edit"
                  type="button"
                  onClick={() => setPickerOpen(true)}
                >
                  {formatRange(customRange)}
                </button>
              )}
            </div>

              <TransactionTable transactions={filtered} />
            </div>
          </div>
        </>
      )}
      <ExportDialog popover={exporter} transactions={filtered} />
      {pickerOpen && (
        <DateRangePicker
          initialRange={customRange}
          onApply={range => {
            setCustomRange(range)
            setPeriod('Custom')
            setPickerOpen(false)
          }}
          onClose={closePicker}
        />
      )}
    </AppShell>
  )
}
