import { test, expect } from '@playwright/test'
import { showList } from '../fixtures/layout'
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
    await page.getByRole('radio', { name: '日本語' }).click()
    await page.getByRole('button', { name: 'Listen', exact: true }).click()

    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar).toContainText('JA summary')
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

    await showList(page)
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
    expect(await page.locator('audio').count()).toBe(1)
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test('wraps a long title to two lines and keeps speed in reach', async ({ page }) => {
      await seedBookmark({
        url: 'https://vercel.example.com/isr',
        title: 'Incremental static regeneration, explained for teams shipping large sites',
        summary: 'A summary to play.',
      })
      await signIn(page)
      await page.getByRole('button', { name: /Play unread/ }).click()
      const bar = page.getByRole('region', { name: 'Audio player' })
      await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

      const title = bar.getByText(/^Incremental static regeneration/)
      const lines = await title.evaluate(
        (element) =>
          element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight)
      )
      expect(Math.round(lines)).toBe(2)
      await expect(title).toHaveText(
        'Incremental static regeneration, explained for teams shipping large sites'
      )

      await bar.getByRole('button', { name: 'Speed 1×' }).click()
      await expect(bar.getByRole('button', { name: /^Speed 1\.\d+×$/ })).toBeVisible()
    })
  })
})
