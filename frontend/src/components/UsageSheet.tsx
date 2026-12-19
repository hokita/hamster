import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faXmark } from '@fortawesome/free-solid-svg-icons'
import type { UsageSummary } from '../api'
import {
  formatChars,
  formatReset,
  monthName,
  resetDay,
  summariesLeft,
  viewerTimeZone,
} from '../usage/format'
import { useDialogFocus } from './useDialogFocus'

const BAR_COLORS: Record<UsageSummary['state'], string> = {
  ok: 'bg-amber-700',
  warn: 'bg-amber-500',
  over: 'bg-red-600',
}

function Row({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-gray-100 py-2 text-sm">
      <dt className="text-gray-500">{label}</dt>
      <dd className="m-0 text-right text-gray-900 tabular-nums">{children}</dd>
    </div>
  )
}

export default function UsageSheet({
  usage,
  onClose,
  onHardStopChange,
}: {
  usage: UsageSummary
  onClose: () => void
  onHardStopChange: (on: boolean) => void
}) {
  const { ref, onKeyDown } = useDialogFocus<HTMLDivElement>(onClose)
  const timeZone = viewerTimeZone()
  const fill = Math.min(100, usage.percent)

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-gray-900/30 sm:bg-transparent"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="usage-sheet-title"
        onKeyDown={onKeyDown}
        className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[24rem] sm:rounded-xl sm:p-5"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-300 sm:hidden"
        />
        <div className="flex items-start justify-between gap-2">
          <h2 id="usage-sheet-title" className="m-0 text-base font-semibold text-gray-900">
            Read-aloud usage
          </h2>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-xs text-gray-500">
              {monthName(usage.month)} · Chirp 3 HD
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close usage"
              className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </button>
          </div>
        </div>
        <p className="m-0 mt-2 text-gray-500">
          <span className="text-3xl font-bold text-gray-900 tabular-nums">
            {formatChars(usage.usedChars)}
          </span>{' '}
          / {formatChars(usage.limit)} chars
        </p>
        <div className="relative mt-3 h-2 w-full rounded-full bg-gray-200">
          <div
            className={`h-2 rounded-full ${BAR_COLORS[usage.state]}`}
            style={{ width: `${fill}%` }}
          />
          <div aria-hidden="true" className="absolute top-0 left-[80%] h-2 w-0.5 bg-white" />
        </div>
        <div aria-hidden="true" className="mt-1 flex justify-between text-[11px] text-gray-400">
          <span>0</span>
          <span>80 % warning</span>
          <span>{formatChars(usage.limit / 1_000_000)}M free</span>
        </div>
        {usage.state !== 'ok' && (
          <p
            className={`m-0 mt-3 rounded-md px-3 py-2 text-sm ${
              usage.state === 'over' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {usage.allowPaid
              ? `Paid audio is allowed until ${resetDay(usage.resetsAt, timeZone)}.`
              : usage.state === 'over'
                ? 'The free characters are used up. New audio is paused; saved audio still plays.'
                : `Over 80 %. New audio stops at ${formatChars(usage.limit)} unless you allow paid audio.`}
          </p>
        )}
        <dl className="m-0 mt-3">
          <Row label="Remaining">
            {`${formatChars(usage.remaining)} free left ≈ ${summariesLeft(usage.remaining)} EN summaries`}
          </Row>
          <Row label="Syntheses">
            {`${usage.syntheses} (EN ${formatChars(usage.chars.en)} · JA ${formatChars(usage.chars.ja)} chars)`}
          </Row>
          <Row label="Failed / timed out">
            {`${usage.failures} · ${formatChars(usage.uncertainChars)} chars (counted)`}
          </Row>
          <Row label="Played from saved audio">{`${usage.cacheHits} (no charge)`}</Row>
          <Row label="Resets">{formatReset(usage.resetsAt, timeZone)}</Row>
        </dl>
        <div className="flex items-center justify-between gap-4 border-t border-gray-100 pt-3">
          <span id="usage-hard-stop" className="text-sm text-gray-900">
            Stop new audio at the free limit
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={usage.hardStop}
            aria-labelledby="usage-hard-stop"
            onClick={() => onHardStopChange(!usage.hardStop)}
            className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors cursor-pointer ${
              usage.hardStop ? 'bg-amber-700' : 'bg-gray-300'
            }`}
          >
            <span
              className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                usage.hardStop ? 'left-[1.375rem]' : 'left-0.5'
              }`}
            />
          </button>
        </div>
        <p className="m-0 mt-3 text-xs leading-relaxed text-gray-500">
          Counts this app only, using Google&apos;s rule (every character, spaces and line breaks
          included). Other projects on the same billing account share the same 1M. The official
          figure is in Cloud Billing → Reports.
        </p>
      </div>
    </>
  )
}
