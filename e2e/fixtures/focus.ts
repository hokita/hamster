import type { Page } from '@playwright/test'

const MAX_TAB_STOPS = 80

export async function tabStopsWithoutFocusIndicator(page: Page): Promise<string[]> {
  await page.locator('body').focus()
  const missing: string[] = []
  const seen = new Set<string>()
  for (let step = 0; step < MAX_TAB_STOPS; step++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const element = document.activeElement
      if (!element || element === document.body) return null
      const style = getComputedStyle(element)
      const hasOutline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
      const hasRing =
        style.boxShadow !== 'none' &&
        !/^(rgba\(0, 0, 0, 0\) 0px 0px 0px 0px,?\s*)+$/.test(style.boxShadow)
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? ''
      return {
        id: `${element.tagName.toLowerCase()} "${name.slice(0, 40)}"`,
        visible: hasOutline || hasRing,
      }
    })
    if (!stop || seen.has(stop.id)) break
    seen.add(stop.id)
    if (!stop.visible) missing.push(stop.id)
  }
  return missing
}
