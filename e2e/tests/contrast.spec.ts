import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark, seedUsageMonth } from '../fixtures/firestore'
import { lowContrast } from '../fixtures/contrast'

test.describe('contrast', () => {
  test.beforeEach(async () => {
    await clearFirestore()
    await seedUsageMonth(850_000)
  })

  test('the bookmark list, its rows and the player meet WCAG AA', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
      shortSummary: 'A short first summary.',
      labels: ['web', 'caching'],
    })
    await seedBookmark({ url: 'https://second.example.com/', title: 'Second article' })
    await signIn(page)
    await expect(page.getByRole('link', { name: /Second article/ })).toBeVisible()

    expect(await lowContrast(page)).toEqual([])

    await page.getByRole('button', { name: 'Play unread (1)' }).click()
    await expect(
      page.getByRole('region', { name: 'Audio player' }).getByRole('button', { name: 'Pause' })
    ).toBeVisible()

    expect(await lowContrast(page)).toEqual([])
  })

  test('the usage sheet meets WCAG AA', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'Read-aloud usage 85 percent' }).click()
    await expect(page.getByRole('dialog', { name: 'Read-aloud usage' })).toBeVisible()

    expect(await lowContrast(page)).toEqual([])
  })

  test('the bookmark page meets WCAG AA', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
      labels: ['web'],
    })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await expect(page.getByText('The first summary.')).toBeVisible()

    expect(await lowContrast(page)).toEqual([])
  })

  test('the loading indicators meet WCAG AA for graphics', async ({ page }) => {
    await signIn(page)
    await page.route('**/api/bookmarks', () => new Promise(() => {}))
    await page.reload()
    await expect(page.getByRole('status', { name: 'Loading bookmarks' })).toBeVisible()

    expect(await lowContrast(page)).toEqual([])
  })
})
