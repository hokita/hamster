import { expect, type Page } from '@playwright/test'

export const AUTH_EMULATOR_URL = 'http://localhost:9099'
export const TEST_EMAIL = 'e2e@example.com'

export async function signIn(page: Page) {
  await page.goto('/')
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  const popup = await popupOpened
  await popup.waitForLoadState('load')
  await popup.getByText(TEST_EMAIL).click()
  await expect(page.getByRole('button', { name: 'Add bookmark' })).toBeVisible()
}
