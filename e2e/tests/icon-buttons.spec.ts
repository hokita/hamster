import { test, expect, type Page } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark, seedUsageMonth } from '../fixtures/firestore'
import { iconButtonsBelow } from '../fixtures/iconButtons'

const MIN_TARGET_PX = 40

async function openPlayerOverTwoBookmarks(page: Page) {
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
  await expect(page.getByRole('region', { name: 'Audio player' })).toBeVisible()
}

test.describe('icon buttons', () => {
  test.beforeEach(async () => {
    await clearFirestore()
  })

  test('list rows and the player give every icon button a 40px target', async ({ page }) => {
    await openPlayerOverTwoBookmarks(page)

    expect(await iconButtonsBelow(page, MIN_TARGET_PX)).toEqual([])
  })

  test('list rows and the player keep 40px targets on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openPlayerOverTwoBookmarks(page)

    expect(await iconButtonsBelow(page, MIN_TARGET_PX)).toEqual([])
  })

  test('the usage sheet close button is a 40px target', async ({ page }) => {
    await seedUsageMonth(850_000)
    await signIn(page)
    await page.getByRole('button', { name: /^Read-aloud \d+% used$/ }).click()
    await expect(page.getByRole('dialog', { name: 'Read-aloud usage' })).toBeVisible()

    expect(await iconButtonsBelow(page, MIN_TARGET_PX)).toEqual([])
  })
})
