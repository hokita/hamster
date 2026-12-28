import { test, expect } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark } from '../fixtures/firestore'

test.describe('ask about an article', () => {
  test.beforeEach(async ({ page }) => {
    await clearFirestore()
    await signIn(page)
  })

  test('offers a question box on the bookmark page', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://example.com',
      title: 'Example Domain',
      summary: 'A stored summary.',
    })

    await page.goto(`/bookmarks/${id}`)

    await expect(page.getByRole('heading', { name: 'Ask about this article' })).toBeVisible()
    await expect(page.getByLabel('Ask about this article')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ask' })).toBeDisabled()
  })

  test('sends the question with Ctrl+Enter', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://example.com',
      title: 'Example Domain',
      summary: 'A stored summary.',
    })

    await page.goto(`/bookmarks/${id}`)
    const box = page.getByLabel('Ask about this article')
    await box.fill('What is this page about?')
    await box.press('Control+Enter')

    await expect(page.getByRole('log', { name: 'Conversation' })).toContainText(
      'What is this page about?'
    )
    await expect(box).toHaveValue('')
  })

  test('keeps the question and offers a retry when answering fails', async ({ page }) => {
    const id = await seedBookmark({
      url: 'https://example.com',
      title: 'Example Domain',
      summary: 'A stored summary.',
    })

    await page.goto(`/bookmarks/${id}`)
    await page.getByLabel('Ask about this article').fill('What is this page about?')
    await page.getByRole('button', { name: 'Ask' }).click()

    await expect(page.getByText('What is this page about?')).toBeVisible()
    await expect(page.getByText("Couldn't answer that question.")).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retry' })).toBeEnabled()
  })
})
