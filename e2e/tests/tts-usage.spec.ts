import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import {
  clearFirestore,
  countDocuments,
  seedBookmark,
  seedUsageMonth,
} from '../fixtures/firestore'

test.describe('read-aloud usage meter', () => {
  test.beforeEach(async () => {
    await clearFirestore()
  })

  test('warns from 80 % and shows the month in the usage sheet', async ({ page }) => {
    await seedUsageMonth(850_000)
    await signIn(page)

    const chip = page.getByRole('button', { name: 'Read-aloud usage 85 percent' })
    await expect(chip).toHaveText('85%')
    await expect(chip).toHaveAttribute('data-state', 'warn')
    await expect(page.getByRole('status')).toContainText("85 % of this month's free characters")

    await chip.click()
    const sheet = page.getByRole('dialog', { name: 'Read-aloud usage' })
    await expect(sheet).toContainText('850,000 / 1,000,000 chars')
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
  })

  test('stops new audio at the free limit without calling the synthesizer', async ({ page }) => {
    await seedUsageMonth(1_000_000)
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)

    await expect(page.getByRole('button', { name: 'Read-aloud usage 100 percent' })).toBeVisible()
    await page.getByRole('button', { name: 'Play unread (1)' }).click()

    const dialog = page.getByRole('dialog', { name: 'Free read-aloud limit reached' })
    await expect(dialog).toContainText('“First article” has no saved audio')
    await expect(dialog.getByRole('button', { name: /Allow paid audio until/ })).toBeVisible()
    expect(await countDocuments('ttsUsage')).toBe(0)

    await dialog.getByRole('button', { name: 'Play saved audio only' }).click()
    await expect(dialog).toHaveCount(0)
    expect(await countDocuments('ttsUsage')).toBe(0)
  })

  test('plays saved audio only, without making audio for a later item that would fit', async ({
    page,
  }) => {
    await seedUsageMonth(999_990)
    await seedBookmark({ url: 'https://small.example.com/', title: 'Small one', summary: 'Hi.' })
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary is longer than what is left.',
    })
    await signIn(page)

    await page.getByRole('button', { name: 'Play unread (2)' }).click()
    const dialog = page.getByRole('dialog', { name: 'Free read-aloud limit reached' })
    await expect(dialog).toContainText('“First article” has no saved audio')
    await dialog.getByRole('button', { name: 'Play saved audio only' }).click()

    await expect(page.getByRole('region', { name: 'Audio player' })).toHaveCount(0)
    expect(await countDocuments('ttsUsage')).toBe(0)
  })

  test('makes paid audio after the user allows it', async ({ page }) => {
    await seedUsageMonth(1_000_000)
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)

    await page.getByRole('button', { name: 'Play unread (1)' }).click()
    await page.getByRole('button', { name: /Allow paid audio until/ }).click()

    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
    expect(await countDocuments('ttsUsage')).toBe(1)
  })
})
