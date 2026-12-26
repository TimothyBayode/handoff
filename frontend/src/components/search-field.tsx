import { useEffect, type ComponentPropsWithoutRef, type ReactNode, type RefObject } from 'react'
import { Command, Search } from 'lucide-react'

export type SearchFieldProps = ComponentPropsWithoutRef<'input'> & {
  inputRef: RefObject<HTMLInputElement | null>
  trailing?: ReactNode
  onShortcut?: () => void
}

export default function SearchField({ inputRef, trailing, onShortcut, ...inputProps }: SearchFieldProps) {
  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      const field = inputRef.current
      if (
        !field ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'k' ||
        document.querySelector('dialog:modal')
      ) {
        return
      }

      event.preventDefault()
      field.focus()
      onShortcut?.()
    }

    document.addEventListener('keydown', handleShortcut)
    return () => document.removeEventListener('keydown', handleShortcut)
  }, [inputRef, onShortcut])

  return (
    <div className="search-field">
      <label className="search-entry">
        <Search size={22} aria-hidden="true" />
        <input ref={inputRef} aria-keyshortcuts="Meta+K Control+K" autoComplete="off" {...inputProps} />
        <span className="shortcut" aria-hidden="true">
          <Command size={13} /> K
        </span>
      </label>
      {trailing}
    </div>
  )
}
