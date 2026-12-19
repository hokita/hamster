import { describe, expect, it } from 'vitest'
import { formatChars, formatReset, monthName, resetDay, summariesLeft } from './format'

describe('usage formatting', () => {
  it('shows the reset in the viewer time zone and in PT', () => {
    expect(formatReset('2027-01-01T08:00:00.000Z', 'Asia/Tokyo')).toBe(
      'Jan 1, 17:00 JST (00:00 PT)'
    )
    expect(formatReset('2027-01-01T08:00:00.000Z', 'America/Los_Angeles')).toBe(
      'Jan 1, 00:00 PST (00:00 PT)'
    )
    expect(formatReset('2027-01-01T08:00:00.000Z', 'Europe/London')).toBe(
      'Jan 1, 08:00 GMT (00:00 PT)'
    )
  })

  it('names the reset day in the viewer time zone', () => {
    expect(resetDay('2027-01-01T08:00:00.000Z', 'Asia/Tokyo')).toBe('Jan 1')
    expect(resetDay('2027-01-01T08:00:00.000Z', 'Pacific/Honolulu')).toBe('Dec 31')
  })

  it('formats numbers the en-US way', () => {
    expect(formatChars(412380)).toBe('412,380')
  })

  it('estimates the English summaries left', () => {
    expect(summariesLeft(587_620)).toBe(168)
    expect(summariesLeft(0)).toBe(0)
  })

  it('names the usage month', () => {
    expect(monthName('2026-12')).toBe('December')
    expect(monthName('2027-01')).toBe('January')
  })
})
