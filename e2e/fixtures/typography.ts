import type { Page } from '@playwright/test'

export interface Typography {
  fontSizes: string[]
  uppercase: string[]
}

export function typographyOf(page: Page): Promise<Typography> {
  return page.evaluate(() => {
    const sizes = new Set<string>()
    const uppercase: string[] = []
    for (const element of document.querySelectorAll('body *')) {
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue
      const ownText = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim() ?? '')
        .join('')
      if (!ownText) continue
      sizes.add(style.fontSize)
      if (style.textTransform === 'uppercase') uppercase.push(ownText.slice(0, 40))
    }
    return {
      fontSizes: [...sizes].sort((a, b) => parseFloat(a) - parseFloat(b)),
      uppercase,
    }
  })
}
