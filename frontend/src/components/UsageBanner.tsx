import { useUsage } from '../usage/useUsage'
import { formatReset, resetDay, summariesLeft, viewerTimeZone } from '../usage/format'

export default function UsageBanner() {
  const { usage } = useUsage()
  if (!usage || usage.state === 'ok') return null
  const timeZone = viewerTimeZone()
  const over = usage.state === 'over'

  return (
    <div
      role="status"
      className={`mx-4 mt-4 rounded-md border px-3 py-2 text-sm ${
        over
          ? 'border-red-200 bg-red-50 text-red-800'
          : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      {over ? (
        <>
          <strong>Free read-aloud limit reached.</strong>{' '}
          {usage.allowPaid
            ? `Paid audio is allowed until ${resetDay(usage.resetsAt, timeZone)}.`
            : `Saved audio still plays; new audio is paused until ${formatReset(usage.resetsAt, timeZone)}.`}
        </>
      ) : (
        <>
          <strong>Read-aloud: {usage.percent} % of this month&apos;s free characters used,</strong>{' '}
          about {summariesLeft(usage.remaining)} summaries left. New audio stops at 100 %.
        </>
      )}
    </div>
  )
}
