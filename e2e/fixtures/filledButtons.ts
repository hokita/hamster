import type { Locator } from '@playwright/test'

export function enabledFilledButtons(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No 2D canvas context')
    const isFilled = (color: string) => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = '#000'
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
      return a > 128 && Math.max(r, g, b) < 200
    }
    return [...root.querySelectorAll('button')]
      .filter((button) => !button.disabled && button.getBoundingClientRect().width > 0)
      .filter((button) => !button.closest('[role="region"][aria-label="Audio player"]'))
      .filter((button) => isFilled(getComputedStyle(button).backgroundColor))
      .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
  })
}
