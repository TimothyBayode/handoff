import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
} from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  customRangeError,
  customRangeValid,
  dateFromKey,
  dateKeyFromDate,
  MAX_CUSTOM_RANGE_DAYS,
  type TransactionDateRange,
} from '../../transactions/data'

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })
const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})
const weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1)
}

function addDays(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount)
}

function calendarCells(month: Date) {
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const firstWeekday = new Date(year, monthIndex, 1).getDay()
  const totalDays = new Date(year, monthIndex + 1, 0).getDate()
  const cells: Array<string | null> = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= totalDays; day += 1) {
    cells.push(dateKeyFromDate(new Date(year, monthIndex, day)))
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function displayDate(key: string) {
  const date = dateFromKey(key)
  return date ? dateFormat.format(date) : key
}

function isDialogBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < left ||
    event.clientX >= right ||
    event.clientY < top ||
    event.clientY >= bottom
  )
}

export default function DateRangePicker({
  initialRange,
  onApply,
  onClose,
}: {
  initialRange: TransactionDateRange | null
  onApply: (range: TransactionDateRange) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  const titleId = useId()
  const initialStart = initialRange?.start ?? ''
  const initialEnd = initialRange?.end ?? ''
  const [viewMonth, setViewMonth] = useState(() => {
    const start = dateFromKey(initialStart)
    return startOfMonth(start ?? new Date())
  })
  const [draftStart, setDraftStart] = useState(initialStart)
  const [draftEnd, setDraftEnd] = useState(initialEnd)

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    if (!node.open) node.showModal()
    return () => {
      if (node.open) node.close()
    }
  }, [])

  const selectingEnd = Boolean(draftStart && !draftEnd)
  const startDate = dateFromKey(draftStart)
  const maxEndKey = selectingEnd && startDate
    ? dateKeyFromDate(addDays(startDate, MAX_CUSTOM_RANGE_DAYS))
    : null
  const selectedRange = draftStart && draftEnd
    ? { start: draftStart, end: draftEnd }
    : null
  const error = selectedRange ? customRangeError(selectedRange) : ''
  const canApply = customRangeValid(selectedRange)
  const nextMonth = addMonths(viewMonth, 1)

  function chooseDay(key: string) {
    if (!draftStart || draftEnd) {
      setDraftStart(key)
      setDraftEnd('')
      return
    }
    if (key < draftStart) {
      setDraftStart(key)
      setDraftEnd('')
      return
    }
    setDraftEnd(key)
  }

  function renderMonth(month: Date) {
    const cells = calendarCells(month)
    return (
      <section className="transaction-calendar-month" aria-label={monthFormat.format(month)}>
        <h3 className="transaction-calendar-title">{monthFormat.format(month)}</h3>
        <div className="transaction-calendar-grid">
          {weekdays.map(weekday => (
            <span key={weekday} className="transaction-calendar-weekday" aria-hidden="true">
              {weekday}
            </span>
          ))}
          {cells.map((key, index) => {
            if (!key) return <span key={`blank-${index}`} className="transaction-calendar-blank" />
            const inRange = Boolean(
              draftStart && draftEnd && key >= draftStart && key <= draftEnd,
            )
            const isStart = key === draftStart
            const isEnd = key === draftEnd
            const disabled = Boolean(maxEndKey && key > maxEndKey)
            const className = [
              'transaction-calendar-day',
              inRange ? 'is-in-range' : '',
              isStart ? 'is-start' : '',
              isEnd ? 'is-end' : '',
            ].filter(Boolean).join(' ')
            return (
              <button
                key={key}
                type="button"
                className={className}
                disabled={disabled}
                aria-label={displayDate(key)}
                aria-pressed={isStart || isEnd}
                onClick={() => chooseDay(key)}
              >
                {Number(key.slice(-2))}
              </button>
            )
          })}
        </div>
      </section>
    )
  }

  return (
    <dialog
      ref={dialog}
      className="transaction-date-dialog"
      aria-labelledby={titleId}
      onPointerDown={event => {
        pressedBackdrop.current = isDialogBackdrop(event)
      }}
      onClick={event => {
        const shouldClose = pressedBackdrop.current && isDialogBackdrop(event)
        pressedBackdrop.current = false
        if (shouldClose) event.currentTarget.close()
      }}
      onClose={event => {
        if (!event.currentTarget.open) onClose()
      }}
    >
      <div className="transaction-date-head">
        <div>
          <h2 id={titleId}>Choose a date range</h2>
          <p className="hire-muted">
            Select both dates. Ranges can span up to {MAX_CUSTOM_RANGE_DAYS} days (about five months).
          </p>
        </div>
        <div className="transaction-calendar-controls">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setViewMonth(addMonths(viewMonth, -1))}
          >
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => setViewMonth(addMonths(viewMonth, 1))}
          >
            <ChevronRight size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close date range"
            onClick={() => dialog.current?.close()}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="transaction-calendars">
        {renderMonth(viewMonth)}
        {renderMonth(nextMonth)}
      </div>

      <div className="transaction-date-footer">
        <p className="transaction-date-selection" role="status">
          {!draftStart
            ? 'Choose a start date.'
            : !draftEnd
              ? `${displayDate(draftStart)} selected. Choose an end date.`
              : `${displayDate(draftStart)} – ${displayDate(draftEnd)}`}
        </p>
        <div className="transaction-date-actions">
          <button
            className="hire-button"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            className="hire-button hire-primary"
            type="button"
            disabled={!canApply}
            onClick={() => {
              if (selectedRange) onApply(selectedRange)
            }}
          >
            Apply range
          </button>
        </div>
      </div>
      {error && <p className="hire-export-error" role="alert">{error}</p>}
    </dialog>
  )
}
