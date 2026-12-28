import type { UsageSummary } from '../api'

export const USAGE_BAR_COLORS: Record<UsageSummary['state'], string> = {
  ok: 'bg-amber-700',
  warn: 'bg-amber-500',
  over: 'bg-red-600',
}
