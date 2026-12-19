import { describe, expect, it } from 'vitest'
import { entryStatus, toUsageSummary } from './ttsUsageStore'

describe('toUsageSummary', () => {
  it('sums ok, uncertain and pending chars as used', () => {
    const summary = toUsageSummary({
      month: '2026-12',
      limit: 1_000_000,
      monthly: {
        okChars: 400_000,
        uncertainChars: 10_000,
        pendingChars: 2_380,
        rejectedChars: 5_000,
        syntheses: 120,
        failures: 2,
        cacheHits: 30,
        chars: { en: 300_000, ja: 110_000 },
      },
      settings: undefined,
    })

    expect(summary).toEqual({
      month: '2026-12',
      limit: 1_000_000,
      usedChars: 412_380,
      okChars: 400_000,
      uncertainChars: 10_000,
      pendingChars: 2_380,
      remaining: 587_620,
      percent: 41,
      state: 'ok',
      syntheses: 120,
      failures: 2,
      cacheHits: 30,
      chars: { en: 300_000, ja: 110_000 },
      resetsAt: '2027-01-01T08:00:00.000Z',
      hardStop: true,
      allowPaid: false,
    })
  })

  it('reads a missing month as zero and never reports negative remaining', () => {
    expect(
      toUsageSummary({ month: '2027-01', limit: 100, monthly: undefined, settings: undefined })
    ).toMatchObject({ usedChars: 0, remaining: 100, percent: 0, chars: { en: 0, ja: 0 } })
    expect(
      toUsageSummary({
        month: '2027-01',
        limit: 100,
        monthly: { okChars: 150 },
        settings: undefined,
      })
    ).toMatchObject({ remaining: 0, percent: 150, state: 'over' })
  })

  it('floors the percent so 99.9 % still shows 99', () => {
    expect(
      toUsageSummary({
        month: '2027-01',
        limit: 1000,
        monthly: { okChars: 999 },
        settings: undefined,
      }).percent
    ).toBe(99)
  })

  it('allows paid audio when the hard stop is off or the allowance is this month', () => {
    const base = { month: '2027-01', limit: 100, monthly: undefined }
    expect(toUsageSummary({ ...base, settings: { hardStop: false } }).allowPaid).toBe(true)
    expect(toUsageSummary({ ...base, settings: { allowPaidMonth: '2027-01' } }).allowPaid).toBe(
      true
    )
    expect(toUsageSummary({ ...base, settings: { allowPaidMonth: '2026-12' } }).allowPaid).toBe(
      false
    )
  })
})

describe('entryStatus', () => {
  it('is ok, partial or failed', () => {
    expect(entryStatus({ okChars: 10, uncertainChars: 0, rejectedChars: 0 })).toBe('ok')
    expect(entryStatus({ okChars: 10, uncertainChars: 1, rejectedChars: 0 })).toBe('partial')
    expect(entryStatus({ okChars: 0, uncertainChars: 1, rejectedChars: 0 })).toBe('failed')
    expect(entryStatus({ okChars: 0, uncertainChars: 0, rejectedChars: 0, errorCode: 'X' })).toBe(
      'failed'
    )
  })
})
