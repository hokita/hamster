import { useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBan, faTriangleExclamation, faVolumeLow } from '@fortawesome/free-solid-svg-icons'
import type { UsageSummary } from '../api'
import { useUsage } from '../usage/useUsage'
import UsageSheet from './UsageSheet'

const CHIP_STYLES: Record<UsageSummary['state'], string> = {
  ok: 'border-gray-300 text-gray-600 hover:bg-gray-50',
  warn: 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100',
  over: 'border-red-400 bg-red-50 text-red-700 hover:bg-red-100',
}

const CHIP_ICONS = { ok: faVolumeLow, warn: faTriangleExclamation, over: faBan }

export default function UsageChip() {
  const { usage, setHardStop } = useUsage()
  const [open, setOpen] = useState(false)
  const chipRef = useRef<HTMLButtonElement>(null)
  if (!usage) return null

  function close() {
    setOpen(false)
    chipRef.current?.focus()
  }

  return (
    <div className="relative">
      <button
        ref={chipRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Read-aloud usage ${usage.percent} percent`}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-state={usage.state}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium tabular-nums cursor-pointer ${CHIP_STYLES[usage.state]}`}
      >
        <FontAwesomeIcon icon={CHIP_ICONS[usage.state]} size="sm" aria-hidden="true" />
        {usage.percent}%
      </button>
      {open && (
        <UsageSheet usage={usage} onClose={close} onHardStopChange={(on) => void setHardStop(on)} />
      )}
    </div>
  )
}
