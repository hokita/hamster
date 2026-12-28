import type { Page } from '@playwright/test'

export interface SmallTarget {
  name: string
  width: number
  height: number
}

export function iconButtonsBelow(page: Page, minSize: number): Promise<SmallTarget[]> {
  return page.evaluate(
    ({ minSize }) => {
      const buttons = document.querySelectorAll<HTMLButtonElement>(
        'button[aria-label]:not([aria-pressed]):not([role="switch"])'
      )
      return [...buttons]
        .filter((button) => !/\p{L}/u.test(button.textContent ?? ''))
        .map((button) => {
          const { width, height } = button.getBoundingClientRect()
          return { name: button.getAttribute('aria-label') ?? '', width, height }
        })
        .filter(({ width }) => width > 0)
        .filter(({ width, height }) => width < minSize || height < minSize)
    },
    { minSize }
  )
}
