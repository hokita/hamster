import type { Page } from '@playwright/test'

export interface ContrastFailure {
  kind: 'text' | 'icon'
  element: string
  ratio: number
  required: number
}

export function lowContrast(page: Page): Promise<ContrastFailure[]> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No 2D canvas context')

    type Rgba = { r: number; g: number; b: number; a: number }
    const toRgba = (color: string): Rgba => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = '#000'
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
      return { r, g, b, a: a / 255 }
    }
    const over = (top: Rgba, bottom: Rgba): Rgba => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1,
    })
    const luminance = ({ r, g, b }: Rgba) => {
      const channel = (value: number) => {
        const v = value / 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    }
    const backgroundOf = (element: Element): Rgba => {
      const layers: Rgba[] = []
      for (let node: Element | null = element; node; node = node.parentElement) {
        const color = toRgba(getComputedStyle(node).backgroundColor)
        if (color.a > 0) layers.push(color)
        if (color.a >= 1) break
      }
      return layers.reduceRight<Rgba>((base, layer) => over(layer, base), {
        r: 255,
        g: 255,
        b: 255,
        a: 1,
      })
    }
    const opacityOf = (element: Element) => {
      let opacity = 1
      for (let node: Element | null = element; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity)
      }
      return opacity
    }
    const ratioOf = (element: Element, pseudo?: string) => {
      const background = backgroundOf(element)
      const color = toRgba(getComputedStyle(element, pseudo).color)
      const foreground = over({ ...color, a: color.a * opacityOf(element) }, background)
      const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
      return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100
    }
    const isShown = (element: Element) => {
      const box = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return box.width > 0 && box.height > 0 && style.visibility !== 'hidden'
    }
    const isDisabled = (element: Element) => element.closest(':disabled, [aria-disabled="true"]')
    const label = (element: Element) =>
      `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}"`

    const failures: ContrastFailure[] = []
    for (const element of document.querySelectorAll('body *')) {
      if (!isShown(element) || isDisabled(element)) continue
      const ownText = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim() ?? '')
        .join('')
      if (!ownText) continue
      const style = getComputedStyle(element)
      const size = parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
      const required = large ? 3 : 4.5
      const ratio = ratioOf(element)
      if (ratio < required)
        failures.push({ kind: 'text', element: label(element), ratio, required })
    }
    for (const field of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
      if (!isShown(field) || isDisabled(field)) continue
      const ratio = ratioOf(field, '::placeholder')
      if (ratio < 4.5) failures.push({ kind: 'text', element: label(field), ratio, required: 4.5 })
    }
    for (const icon of document.querySelectorAll('button svg, a svg, [role="status"] svg')) {
      if (!isShown(icon) || isDisabled(icon)) continue
      const ratio = ratioOf(icon)
      if (ratio < 3) {
        const control = icon.closest('button, a, [role="status"]') ?? icon
        failures.push({ kind: 'icon', element: label(control), ratio, required: 3 })
      }
    }
    return failures
  })
}
