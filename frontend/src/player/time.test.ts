import { describe, expect, it } from 'vitest'
import { formatClock } from './time'

describe('formatClock', () => {
  it('formats minutes and seconds', () => {
    expect(formatClock(94)).toBe('1:34')
    expect(formatClock(245.9)).toBe('4:05')
    expect(formatClock(5)).toBe('0:05')
  })

  it('shows hours for long audio', () => {
    expect(formatClock(3725)).toBe('1:02:05')
  })

  it('reads an unknown duration as zero', () => {
    expect(formatClock(Number.NaN)).toBe('0:00')
    expect(formatClock(Infinity)).toBe('0:00')
  })
})
