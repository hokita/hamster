import { vi } from 'vitest'
import type { UsageSummary } from '../api'
import type { UsageApi } from '../usage/useUsage'

export const baseUsage: UsageSummary = {
  month: '2026-12',
  limit: 1_000_000,
  usedChars: 412_380,
  okChars: 402_380,
  uncertainChars: 10_000,
  pendingChars: 0,
  remaining: 587_620,
  percent: 41,
  state: 'ok',
  syntheses: 118,
  failures: 2,
  cacheHits: 37,
  chars: { en: 300_000, ja: 112_380 },
  resetsAt: '2027-01-01T08:00:00.000Z',
  hardStop: true,
  allowPaid: false,
}

export function fakeUsageApi(usage: UsageSummary | null = baseUsage): UsageApi {
  return {
    usage,
    enabled: usage !== null,
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(),
    setHardStop: vi.fn(async () => undefined),
    allowPaidThisMonth: vi.fn(async () => undefined),
  }
}
