import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark } from '../fixtures/firestore'
import { tabStopsWithoutFocusIndicator } from '../fixtures/focus'

test.describe('keyboard focus', () => {
  test.beforeEach(async () => {
    await clearFirestore()
  })

  test('every tab stop on the bookmark list shows focus', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await expect(page.getByRole('link', { name: /First article/ })).toBeVisible()

    expect(await tabStopsWithoutFocusIndicator(page)).toEqual([])
  })

  test('every tab stop on the bookmark page shows focus', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await expect(page.getByText('The first summary.')).toBeVisible()

    expect(await tabStopsWithoutFocusIndicator(page)).toEqual([])
  })
})
