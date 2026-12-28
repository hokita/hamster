import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark } from '../fixtures/firestore'

const ENGLISH_SUMMARY = 'The article explains widgets.'
const JAPANESE_SUMMARY = 'この記事はウィジェットの仕組みを説明しています。'
const STORED_TRANSLATION = 'この記事はウィジェットを説明する。'

test.describe('the stored Japanese translation of a summary', () => {
  test.beforeEach(async ({ page }) => {
    await clearFirestore()
    await signIn(page)
  })

  test('opens in English and switches to the stored Japanese and back', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://example.com',
      title: 'Example Domain',
      summary: ENGLISH_SUMMARY,
      summaryTranslation: STORED_TRANSLATION,
    })

    await page.goto(`/bookmarks/${id}`)

    await expect(page.getByText(ENGLISH_SUMMARY)).toBeVisible()
    await page.getByRole('radio', { name: '日本語' }).click()
    await expect(page.getByText(STORED_TRANSLATION)).toBeVisible()
    await expect(page.getByText(ENGLISH_SUMMARY)).toHaveCount(0)

    await page.getByRole('radio', { name: 'English' }).click()
    await expect(page.getByText(ENGLISH_SUMMARY)).toBeVisible()
  })

  test('offers no language switch for an English summary without a translation', async ({
    page,
  }) => {
    const id = await seedBookmark({
      url: 'https://example.com',
      title: 'Example Domain',
      summary: ENGLISH_SUMMARY,
    })

    await page.goto(`/bookmarks/${id}`)

    await expect(page.getByText(ENGLISH_SUMMARY)).toBeVisible()
    await expect(page.getByRole('button', { name: 'More actions' })).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Summary language' })).toHaveCount(0)
  })

  test('offers none for a summary that is already Japanese', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://example.com',
      title: 'Example Domain',
      summary: JAPANESE_SUMMARY,
    })

    await page.goto(`/bookmarks/${id}`)

    await expect(page.getByText(JAPANESE_SUMMARY)).toBeVisible()
    await expect(page.getByRole('button', { name: 'More actions' })).toBeVisible()
    await expect(page.getByRole('radiogroup', { name: 'Summary language' })).toHaveCount(0)
  })
})
