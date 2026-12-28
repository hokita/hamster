import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { UsageSummary } from '../api'
import { useUsage } from '../usage/useUsage'
import { USAGE_BAR_COLORS } from '../usage/barColors'
import UsageSheet from './UsageSheet'

const TEXT_COLORS: Record<UsageSummary['state'], string> = {
  ok: 'text-gray-700',
  warn: 'text-amber-800',
  over: 'text-red-700',
}

export default function UsageMeter() {
  const { usage, setHardStop } = useUsage()
  const [open, setOpen] = useState(false)
  const meterRef = useRef<HTMLButtonElement>(null)
  if (!usage) return null

  function close() {
    setOpen(false)
    meterRef.current?.focus()
  }

  return (
    <div className="relative">
      <button
        ref={meterRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-state={usage.state}
        className={`inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-medium tabular-nums hover:bg-gray-50 cursor-pointer ${TEXT_COLORS[usage.state]}`}
      >
        <span aria-hidden="true" className="h-1.5 w-10 rounded-full bg-gray-200">
          <span
            data-testid="usage-meter-fill"
            className={`block h-1.5 rounded-full ${USAGE_BAR_COLORS[usage.state]}`}
            style={{ width: `${Math.min(100, usage.percent)}%` }}
          />
        </span>
        <span>
          <span className="sr-only @md:not-sr-only">Read-aloud</span> {usage.percent}%{' '}
          <span className="sr-only @md:not-sr-only">used</span>
        </span>
      </button>
      {open &&
        createPortal(
          <UsageSheet
            usage={usage}
            onClose={close}
            onHardStopChange={(on) => void setHardStop(on)}
            anchor={meterRef}
          />,
          document.body
        )}
    </div>
  )
}
