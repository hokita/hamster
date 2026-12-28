import { describe, expect, it } from 'vitest'
import { popoverPosition } from './popoverPosition'

describe('popoverPosition', () => {
  it('right-aligns the popover with its anchor, just below it', () => {
    expect(popoverPosition({ bottom: 60, right: 900 }, 1280)).toEqual({ top: 68, right: 380 })
  })

  it('moves it right so it keeps an 8px margin from the left edge', () => {
    expect(popoverPosition({ bottom: 60, right: 280 }, 1280)).toEqual({ top: 68, right: 888 })
  })

  it('keeps an 8px margin from the right edge', () => {
    expect(popoverPosition({ bottom: 60, right: 1278 }, 1280)).toEqual({ top: 68, right: 8 })
  })
})
