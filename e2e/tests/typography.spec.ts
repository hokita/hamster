import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark, seedUsageMonth } from '../fixtures/firestore'
import { typographyOf } from '../fixtures/typography'

const MAX_FONT_SIZES = 4

test.describe('type scale', () => {
  test.beforeEach(async () => {
    await clearFirestore()
    await seedUsageMonth(850_000)
  })

  test('the bookmark list uses at most four font sizes and no uppercase', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
      shortSummary: 'A short first summary.',
      labels: ['web'],
    })
    await signIn(page)
    await expect(page.getByRole('link', { name: /First article/ })).toBeVisible()

    const { fontSizes, uppercase } = await typographyOf(page)
    expect(fontSizes.length, fontSizes.join(' ')).toBeLessThanOrEqual(MAX_FONT_SIZES)
    expect(uppercase).toEqual([])
  })

  test('the usage sheet keeps the page at four font sizes', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: /^Read-aloud \d+% used$/ }).click()
    await expect(page.getByRole('dialog', { name: 'Read-aloud usage' })).toBeVisible()

    const { fontSizes } = await typographyOf(page)
    expect(fontSizes.length, fontSizes.join(' ')).toBeLessThanOrEqual(MAX_FONT_SIZES)
  })

  test('the bookmark page uses at most four font sizes and no uppercase', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
      labels: ['web'],
    })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await expect(page.getByText('The first summary.')).toBeVisible()

    const { fontSizes, uppercase } = await typographyOf(page)
    expect(fontSizes.length, fontSizes.join(' ')).toBeLessThanOrEqual(MAX_FONT_SIZES)
    expect(uppercase).toEqual([])
  })
})
