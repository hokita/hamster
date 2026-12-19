import { useEffect, useState } from 'react'
import { useOptionalPlayer } from '../player/usePlayer'
import type { BlockedItem } from '../player/engine'
import { useUsage } from '../usage/useUsage'
import { formatChars, resetDay, viewerTimeZone } from '../usage/format'
import { useDialogFocus } from './useDialogFocus'

function isVisible(): boolean {
  return document.visibilityState === 'visible'
}

function CapDialogBody({
  blocked,
  resetsAt,
  onAllowPaid,
  onSavedOnly,
  onClose,
}: {
  blocked: BlockedItem
  resetsAt: string | undefined
  onAllowPaid: () => void
  onSavedOnly: () => void
  onClose: () => void
}) {
  const { ref, onKeyDown } = useDialogFocus<HTMLDivElement>(onClose)
  const until = resetsAt ? ` until ${resetDay(resetsAt, viewerTimeZone())}` : ''

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 px-4">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cap-dialog-title"
        onKeyDown={onKeyDown}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
      >
        <h2 id="cap-dialog-title" className="m-0 text-lg font-medium text-gray-900">
          Free read-aloud limit reached
        </h2>
        <p className="m-0 mt-2 text-sm leading-relaxed text-gray-600">
          “{blocked.item.title}” has no saved audio. Making it sends{' '}
          <strong className="text-gray-900">{formatChars(blocked.chars)} characters</strong> ≈{' '}
          <strong className="text-gray-900">¥{formatChars(blocked.estimateJpy)}</strong> at $30 /
          1M. Saved audio keeps playing for free.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={onAllowPaid}
            className="rounded-md bg-amber-700 px-3 py-2.5 text-sm font-medium text-white hover:bg-amber-800 cursor-pointer"
          >
            Allow paid audio{until}
          </button>
          <button
            type="button"
            onClick={onSavedOnly}
            className="rounded-md border border-gray-300 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Play saved audio only
          </button>
        </div>
      </div>
    </div>
  )
}

export default function CapDialog() {
  const player = useOptionalPlayer()
  const { usage, allowPaidThisMonth } = useUsage()
  const blocked = player?.blocked ?? null
  const [visible, setVisible] = useState(isVisible)
  const [dismissed, setDismissed] = useState<BlockedItem | null>(null)

  useEffect(() => {
    function onChange() {
      setVisible(isVisible())
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  if (!player || !blocked || !visible || dismissed === blocked) return null

  async function allowPaid() {
    if (!player || !blocked) return
    setDismissed(blocked)
    try {
      await allowPaidThisMonth()
    } catch {
      setDismissed(null)
      return
    }
    player.retryBlocked()
  }

  return (
    <CapDialogBody
      blocked={blocked}
      resetsAt={usage?.resetsAt}
      onAllowPaid={() => void allowPaid()}
      onSavedOnly={() => {
        setDismissed(blocked)
        player.playSavedOnly()
      }}
      onClose={() => setDismissed(blocked)}
    />
  )
}
