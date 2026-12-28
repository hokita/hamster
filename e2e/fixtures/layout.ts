import type { Page } from '@playwright/test'

const TWO_PANE_MIN_WIDTH = 1024

function isTwoPane(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= TWO_PANE_MIN_WIDTH
}

export async function showList(page: Page) {
  if (isTwoPane(page)) return
  await page.getByRole('link', { name: 'Back to bookmarks' }).click()
}
