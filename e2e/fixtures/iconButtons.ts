import type { Page } from '@playwright/test'

const USAGE_CHIP = 'Read-aloud usage'

export interface SmallTarget {
  name: string
  width: number
  height: number
}

export function iconButtonsBelow(page: Page, minSize: number): Promise<SmallTarget[]> {
  return page.evaluate(
    ({ minSize, usageChip }) => {
      const buttons = document.querySelectorAll<HTMLButtonElement>(
        'button[aria-label]:not([aria-pressed]):not([role="switch"])'
      )
      return [...buttons]
        .filter((button) => !/\p{L}/u.test(button.textContent ?? ''))
        .map((button) => {
          const { width, height } = button.getBoundingClientRect()
          return { name: button.getAttribute('aria-label') ?? '', width, height }
        })
        .filter(({ name, width }) => width > 0 && !name.startsWith(usageChip))
        .filter(({ width, height }) => width < minSize || height < minSize)
    },
    { minSize, usageChip: USAGE_CHIP }
  )
}
