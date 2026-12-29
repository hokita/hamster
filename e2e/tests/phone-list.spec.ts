import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark } from '../fixtures/firestore'

const LONG_TITLE = 'Incremental static regeneration, explained for people who ship static sites'

test.describe('bookmark list on a 390px phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test.beforeEach(async ({ page }) => {
    await clearFirestore()
    await seedBookmark({
      url: 'https://vercel.example.com/isr',
      title: LONG_TITLE,
      summary: 'ISR rebuilds static pages in the background.',
    })
    await signIn(page)
  })

  test('shows titles on up to two lines instead of cutting them to one', async ({ page }) => {
    const title = page.getByText(LONG_TITLE)
    await expect(title).toBeVisible()
    const lineHeight = await title.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
    const height = (await title.boundingBox())?.height ?? 0

    expect(Math.round(height / lineHeight)).toBe(2)
  })

  test('keeps only Listen on the row, with read, open and delete on the bookmark page', async ({
    page,
  }) => {
    const label = `${LONG_TITLE} on vercel.example.com/isr`
    await expect(page.getByRole('button', { name: `Listen to ${label}` })).toBeVisible()
    await expect(
      page.getByRole('button', { name: `Mark as read: ${label}`, includeHidden: true })
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: `Delete ${label}`, includeHidden: true })
    ).toHaveCount(0)
    await expect(
      page.getByRole('link', { name: 'Open vercel.example.com in a new tab', includeHidden: true })
    ).toHaveCount(0)

    await page.getByRole('link', { name: new RegExp(LONG_TITLE) }).click()
    await expect(page.getByRole('button', { name: `Mark as read: ${label}` })).toBeVisible()
    await page.getByRole('button', { name: 'More actions' }).click()
    await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible()
    await expect(page.getByRole('link', { name: /vercel\.example\.com/ })).toHaveAttribute(
      'href',
      'https://vercel.example.com/isr'
    )
  })

  test('keeps the Add bookmark label on one line', async ({ page }) => {
    const lines = await page.getByRole('button', { name: 'Add bookmark' }).evaluate((button) => {
      const label = [...button.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
      )
      if (!label) return 0
      const range = document.createRange()
      range.selectNodeContents(label)
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
    })

    expect(lines).toBe(1)
  })

  test('names the app in a one-row top bar with the meter and Sign out', async ({ page }) => {
    const banner = page.getByRole('banner')
    await expect(banner.getByText('hamster', { exact: true })).toBeVisible()
    await expect(banner.getByRole('button', { name: 'Sign out' })).toBeVisible()

    const height = (await banner.boundingBox())?.height ?? 0
    expect(height).toBeLessThanOrEqual(72)
  })
})
