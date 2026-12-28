import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark } from '../fixtures/firestore'
import { enabledFilledButtons } from '../fixtures/filledButtons'

test.describe('one primary action per view', () => {
  test.beforeEach(async () => {
    await clearFirestore()
  })

  test('the list fills only Add bookmark, also with the player open', async ({ page }) => {
    await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await page.getByLabel('URL').fill('https://example.com')
    await expect(page.getByRole('button', { name: /Play unread/ })).toBeVisible()

    expect(await enabledFilledButtons(page.locator('body'))).toEqual(['Add bookmark'])

    await page.getByRole('button', { name: /Play unread/ }).click()
    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
    expect(await enabledFilledButtons(page.locator('body'))).toEqual(['Add bookmark'])
  })

  test('the bookmark page fills only its Listen/Pause button while the player plays it', async ({
    page,
  }) => {
    const id = await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await page.getByRole('button', { name: 'Listen', exact: true }).click()
    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

    expect(await enabledFilledButtons(page.locator('body'))).toEqual(['Pause'])
    expect(await enabledFilledButtons(bar)).toEqual([])
  })

  test('the bookmark page fills only Listen, also with a question typed', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://first.example.com/',
      title: 'First article',
      summary: 'The first summary.',
    })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await page.getByLabel('Ask about this article').fill('Why?')

    expect(await enabledFilledButtons(page.locator('body'))).toEqual(['Listen'])
  })

  test('a bookmark without a summary fills only Generate summary', async ({ page }) => {
    const id = await seedBookmark({ url: 'https://first.example.com/', title: 'First article' })
    await signIn(page)
    await page.goto(`/bookmarks/${id}`)
    await expect(page.getByRole('button', { name: 'Generate summary' })).toBeVisible()

    expect(await enabledFilledButtons(page.locator('body'))).toEqual(['Generate summary'])
  })
})
