import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark, seedUsageMonth } from '../fixtures/firestore'
import { controlsNotAt, surfaceRadius } from '../fixtures/radius'

const CONTROL_RADIUS = '6px'
const SURFACE_RADIUS = '12px'

test.describe('corner radius', () => {
  test.beforeEach(async () => {
    await clearFirestore()
  })

  test('list controls and the player share one control radius', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await page.getByRole('button', { name: /^Play unread/ }).click()
    await expect(page.getByRole('region', { name: 'Audio player' })).toBeVisible()

    expect(await controlsNotAt(page, CONTROL_RADIUS)).toEqual([])
  })

  test('bookmark page controls share one control radius', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await expect(page.getByText('The first summary.')).toBeVisible()

    expect(await controlsNotAt(page, CONTROL_RADIUS)).toEqual([])
  })

  test('the usage sheet and the limit dialog share one surface radius', async ({ page }) => {
    await seedUsageMonth(1_000_000)
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)

    await page.getByRole('button', { name: 'Read-aloud usage 100 percent' }).click()
    const sheet = page.getByRole('dialog', { name: 'Read-aloud usage' })
    expect(await surfaceRadius(sheet)).toBe(SURFACE_RADIUS)
    await page.getByRole('button', { name: 'Close usage' }).click()

    await page.getByRole('button', { name: 'Play unread (1)' }).click()
    const limit = page.getByRole('dialog', { name: 'Free read-aloud limit reached' })
    expect(await surfaceRadius(limit)).toBe(SURFACE_RADIUS)
  })

  test('the usage sheet keeps the surface radius on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await seedUsageMonth(850_000)
    await signIn(page)
    await page.getByRole('button', { name: /Read-aloud usage/ }).click()

    expect(await surfaceRadius(page.getByRole('dialog', { name: 'Read-aloud usage' }))).toBe(
      SURFACE_RADIUS
    )
  })
})
