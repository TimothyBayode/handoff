import { useRef, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { usePopover } from '../use-popover'

export type TransactionSelectOption = {
  value: string
  label: string
}

export default function TransactionSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly TransactionSelectOption[]
  onChange: (value: string) => void
}) {
  const selected = useRef<HTMLButtonElement>(null)
  const { id, trigger, panel, open, style, toggle, close } = usePopover({
    anchorToTrigger: true,
    initialFocus: selected,
  })
  const selectedLabel = options.find(option => option.value === value)?.label ?? value

  function handleMenuKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Tab') {
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    event.preventDefault()
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
    )
    const current = items.findIndex(item => item === document.activeElement)
    const last = items.length - 1
    let next = 0
    if (event.key === 'End') next = last
    if (event.key === 'ArrowDown') next = current < last ? current + 1 : 0
    if (event.key === 'ArrowUp') next = current > 0 ? current - 1 : last
    items[next]?.focus()
  }

  return (
    <div className="transaction-control">
      <span className="transaction-control-label">{label}</span>
      <span className="transaction-select">
        <button
          ref={trigger}
          type="button"
          className="transaction-select-button"
          aria-label={`${label}: ${selectedLabel}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={toggle}
        >
          <span>{selectedLabel}</span>
          <ChevronDown className="transaction-select-chevron" size={16} aria-hidden="true" />
        </button>
      </span>
      {style && (
        <section
          ref={panel}
          id={id}
          className="popover transaction-select-menu"
          role="menu"
          aria-label={`${label} options`}
          tabIndex={-1}
          style={style}
          onKeyDown={handleMenuKeyDown}
        >
          {options.map(option => (
            <button
              key={option.value}
              ref={option.value === value ? selected : undefined}
              type="button"
              role="menuitemradio"
              aria-label={option.label}
              aria-checked={option.value === value}
              tabIndex={-1}
              onClick={() => {
                onChange(option.value)
                close()
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={14} aria-hidden="true" />}
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
