import type { Locator, Page } from '@playwright/test'

const ROUND_PLAY_BUTTON = ['Pause', 'Play']
const USAGE_CHIP = 'Read-aloud usage'

export interface RadiusMismatch {
  name: string
  radius: string
}

export function controlsNotAt(page: Page, expected: string): Promise<RadiusMismatch[]> {
  return page.evaluate(
    ({ expected, roundPlay, usageChip }) => {
      const controls = document.querySelectorAll<HTMLElement>(
        'button:not([aria-pressed]):not([role="switch"]), input, textarea'
      )
      return [...controls]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => ({
          name: (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim(),
          radius: getComputedStyle(el).borderTopLeftRadius,
        }))
        .filter(
          ({ name, radius }) =>
            radius !== expected && !roundPlay.includes(name) && !name.startsWith(usageChip)
        )
    },
    { expected, roundPlay: ROUND_PLAY_BUTTON, usageChip: USAGE_CHIP }
  )
}

export function surfaceRadius(surface: Locator): Promise<string> {
  return surface.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)
}
