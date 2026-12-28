import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faEllipsis } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

export interface MoreMenuItem {
  label: string
  onSelect: () => void
  disabled?: boolean
}

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 }

export default function MoreMenu({ items }: { items: MoreMenuItem[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const enabled = items.flatMap((item, index) => (item.disabled ? [] : [index]))

  const focusFirstItem = useCallback((menu: HTMLDivElement | null) => {
    menu?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    function closeOnOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    return () => document.removeEventListener('pointerdown', closeOnOutside)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    const step = STEP[event.key]
    if (step === undefined || enabled.length === 0) return
    event.preventDefault()
    const focused = itemRefs.current.findIndex((item) => item === document.activeElement)
    const position = enabled.indexOf(focused)
    const next = enabled[(position + step + enabled.length) % enabled.length]
    itemRefs.current[next]?.focus()
  }

  return (
    <div ref={root} className="relative">
      <Button
        ref={trigger}
        variant="icon"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <FontAwesomeIcon icon={faEllipsis} aria-hidden="true" />
      </Button>
      {open && (
        <div
          ref={focusFirstItem}
          role="menu"
          aria-label="More actions"
          onKeyDown={onKeyDown}
          className="absolute right-0 top-full z-30 mt-1 flex min-w-40 flex-col rounded-md border border-gray-200 bg-white py-1 shadow-lg"
        >
          {items.map((item, index) => (
            <button
              key={item.label}
              ref={(element) => {
                itemRefs.current[index] = element
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              onClick={() => {
                close()
                item.onSelect()
              }}
              className="px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 focus:bg-gray-100 focus:outline-none cursor-pointer disabled:cursor-not-allowed disabled:text-gray-500 disabled:hover:bg-transparent"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
