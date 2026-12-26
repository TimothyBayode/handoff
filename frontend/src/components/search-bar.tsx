import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { X } from 'lucide-react'
import SearchField from './search-field'
import { usePopoverBackdrop } from './use-popover'

export type SearchSuggestion = {
  title: string
  subtitle: string
}

type SearchBarProps = {
  value: string
  onValueChange: (value: string) => void
  suggestions: SearchSuggestion[]
  label: string
  entityLabel: string
  placeholder: string
  type?: string
  action?: ReactNode
}

export default function SearchBar({
  value,
  onValueChange,
  suggestions,
  label,
  entityLabel,
  placeholder,
  type,
  action,
}: SearchBarProps) {
  const listId = useId()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const activeSuggestion = suggestions[activeIndex]
  const activeId = open && activeSuggestion
    ? `${listId}-${activeIndex}`
    : undefined

  usePopoverBackdrop(open)

  const openSearch = useCallback(() => setOpen(true), [])
  const close = useCallback(() => {
    setOpen(false)
    setActiveIndex(-1)
  }, [])

  useEffect(() => {
    if (!open) return

    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) {
        close()
      }
    }

    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open, close])

  useEffect(() => {
    if (activeId) {
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
    }
  }, [activeId])

  function closeAndFocusInput() {
    input.current?.focus({ preventScroll: true })
    close()
  }

  function selectSuggestion(title: string) {
    onValueChange(title)
    closeAndFocusInput()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) {
      return
    }

    if (open && event.key === 'Escape') {
      event.preventDefault()
      closeAndFocusInput()
      return
    }

    if (event.target !== input.current) return

    if (open && event.key === 'Enter') {
      event.preventDefault()
      if (activeSuggestion) selectSuggestion(activeSuggestion.title)
      else close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (!suggestions.length) return

      const lastIndex = suggestions.length - 1
      let nextIndex = (activeIndex + 1) % suggestions.length
      if (event.key === 'ArrowUp') {
        nextIndex = activeIndex > 0 ? activeIndex - 1 : lastIndex
      }
      setActiveIndex(nextIndex)
    }
  }

  return (
    <div className="search-row">
      <div
        ref={box}
        className="search-box"
        data-open={open || undefined}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) close()
        }}
      >
        <div className="search-surface">
          <SearchField
            inputRef={input}
            onShortcut={openSearch}
            type={type}
            role="combobox"
            aria-label={label}
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={activeId}
            placeholder={placeholder}
            value={value}
            onFocus={openSearch}
            onClick={openSearch}
            onChange={(event) => {
              onValueChange(event.target.value)
              setActiveIndex(-1)
              setOpen(true)
            }}
            trailing={open && (
              <button
                type="button"
                className="icon-button popover-close"
                aria-label="Close search suggestions"
                onClick={closeAndFocusInput}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          />
          {open && (
            <div className="search-suggestions">
              <div className="search-suggestion-content">
                <p className="search-suggestion-status" role="status">
                  {suggestions.length ? `${entityLabel} suggestions` : `No matching ${entityLabel.toLowerCase()}s.`}
                </p>
                <ul
                  id={listId}
                  className="search-suggestion-list"
                  role="listbox"
                  aria-label={`${entityLabel} suggestions`}
                  hidden={!suggestions.length}
                >
                  {suggestions.map(({ title, subtitle }, index) => (
                    <li key={title} role="presentation">
                      <button
                        id={`${listId}-${index}`}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        aria-selected={index === activeIndex}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => selectSuggestion(title)}
                      >
                        <strong>{title}</strong>
                        <span>{subtitle}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
      {action}
    </div>
  )
}
