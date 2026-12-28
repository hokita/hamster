import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, countDocuments, seedBookmark } from '../fixtures/firestore'

test.describe('read-aloud', () => {
  test.beforeEach(async () => {
    await clearFirestore()
  })

  test('plays the unread summaries as a queue and marks each read', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await seedBookmark({
      url: 'https://second.example.com/',
      title: 'Second article',
      summary: 'The second summary.',
    })
    await signIn(page)

    await page.getByRole('button', { name: 'Play unread (2)' }).click()

    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar).toContainText('Second article')
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
    await expect(bar).toContainText('Up next: 1')

    await page.locator('audio').evaluate((audio) => audio.dispatchEvent(new Event('ended')))

    await expect(bar).toContainText('First article')
    await expect(page.getByRole('link', { name: /Second article/ })).toContainText('Read')
    await expect(page.getByRole('button', { name: 'Play unread (1)' })).toBeVisible()
    expect(await countDocuments('ttsUsage')).toBe(2)
    await expect(page.getByRole('button', { name: /^Read-aloud \d+% used$/ })).toBeVisible()
  })

  test('keeps playing across pages and listens from the bookmark page', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
      summaryTranslation: '最初の要約です。',
    })
    await signIn(page)

    await page.getByRole('link', { name: /First article/ }).click()
    await page.getByRole('button', { name: 'JA', exact: true }).click()
    await page.getByRole('button', { name: 'Listen', exact: true }).click()

    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar).toContainText('JA summary')
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

    await page.getByRole('link', { name: 'Back to bookmarks' }).click()
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
    expect(await page.locator('audio').count()).toBe(1)
  })
})
