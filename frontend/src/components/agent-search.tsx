import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { X } from 'lucide-react'
import SearchField from './search-field'
import { usePopoverBackdrop } from './use-popover'

export default function AgentSearch({
  query,
  onQueryChange,
  suggestions,
}: {
  query: string
  onQueryChange: (query: string) => void
  suggestions: { title: string; category: string; author: string }[]
}) {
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
    onQueryChange(title)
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
          role="combobox"
          aria-label="Search agents"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={activeId}
          placeholder="Search agents, use cases, categories"
          value={query}
          onFocus={openSearch}
          onClick={openSearch}
          onChange={(event) => {
            onQueryChange(event.target.value)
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
                {suggestions.length ? 'Agent suggestions' : 'No matching agents.'}
              </p>
              <ul
                id={listId}
                className="search-suggestion-list"
                role="listbox"
                aria-label="Agent suggestions"
                hidden={!suggestions.length}
              >
                {suggestions.map(({ title, category, author }, index) => (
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
                      <span>
                        {category} · {author}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
