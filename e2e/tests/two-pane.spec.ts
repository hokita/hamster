import { test, expect, type Page } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { clearFirestore, seedBookmark } from '../fixtures/firestore'

const COUNT = 12

async function seedArticles() {
  for (let n = 1; n <= COUNT; n++) {
    await seedBookmark({
      url: `https://site${n}.example.com/post`,
      title: `Article number ${n}`,
      summary: `Summary of article ${n}.`,
      shortSummary: `Short take on article ${n}.`,
    })
  }
}

const list = (page: Page) => page.getByRole('region', { name: 'Bookmarks' })
const pane = (page: Page) => page.getByRole('region', { name: 'Selected bookmark' })
const row = (page: Page, n: number) =>
  list(page).getByRole('link', { name: new RegExp(`Article number ${n} `) })

test.describe('two-pane layout from 1024px', () => {
  test.beforeEach(async ({ page }) => {
    await clearFirestore()
    await seedArticles()
    await signIn(page)
  })

  test('puts the app name in a full-width top bar above both panes', async ({ page }) => {
    const banner = page.getByRole('banner')
    await expect(banner.getByText('hamster', { exact: true })).toBeVisible()

    const bar = await banner.boundingBox()
    const reader = await pane(page).boundingBox()
    expect(bar?.width).toBe(page.viewportSize()?.width)
    expect(reader?.y ?? 0).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0))
  })

  test('selecting a row keeps the list scroll, marks the row and focuses the summary heading', async ({
    page,
  }) => {
    await expect(pane(page).getByText('No bookmark selected.')).toBeVisible()
    await row(page, 1).scrollIntoViewIfNeeded()
    const scrolled = await list(page).evaluate((element) => element.scrollTop)
    expect(scrolled).toBeGreaterThan(0)

    await row(page, 1).click()

    await expect(page).toHaveURL(/\/bookmarks\//)
    await expect(pane(page).getByText('Summary of article 1.')).toBeVisible()
    await expect(pane(page).getByRole('heading', { level: 1 })).toBeFocused()
    await expect(row(page, 1)).toHaveAttribute('aria-current', 'page')
    expect(await list(page).evaluate((element) => element.scrollTop)).toBe(scrolled)
  })

  test('the list heading and the top bar controls stay on one line', async ({ page }) => {
    const heading = list(page).getByRole('heading', { level: 1 })
    const signOut = page.getByRole('banner').getByRole('button', { name: 'Sign out' })
    await expect(heading).toHaveText(`${COUNT} bookmarks`)

    const lineHeight = (locator: typeof heading) =>
      locator.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight))
    expect((await heading.boundingBox())?.height).toBeLessThanOrEqual(await lineHeight(heading))
    expect((await signOut.boundingBox())?.height).toBeLessThanOrEqual(40)
    await expect(
      page.getByRole('banner').getByRole('button', { name: /^Read-aloud \d+% used$/ })
    ).toBeVisible()
  })

  test('the usage dialog opened from the top bar is drawn in full', async ({ page }) => {
    await page
      .getByRole('banner')
      .getByRole('button', { name: /^Read-aloud \d+% used$/ })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Read-aloud usage' })
    await expect(dialog).toBeVisible()

    const box = await dialog.boundingBox()
    if (!box) throw new Error('usage dialog has no box')
    const corners = [
      [box.x + 4, box.y + 4],
      [box.x + box.width - 4, box.y + 4],
      [box.x + 4, box.y + box.height - 4],
      [box.x + box.width - 4, box.y + box.height - 4],
    ]
    const drawn = await dialog.evaluate(
      (element, points) =>
        points.map(([x, y]) => element.contains(document.elementFromPoint(x, y))),
      corners
    )
    expect(drawn).toEqual([true, true, true, true])
    expect(box.x).toBeGreaterThanOrEqual(0)
  })

  test('the playing audio keeps playing when another row is selected', async ({ page }) => {
    await row(page, COUNT).click()
    await pane(page).getByRole('button', { name: 'Listen', exact: true }).click()
    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

    await row(page, COUNT - 1).click()

    await expect(pane(page).getByText(`Summary of article ${COUNT - 1}.`)).toBeVisible()
    await expect(bar).toContainText(`Article number ${COUNT}`)
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()
  })

  test('a long article scrolls clear of the playing audio bar', async ({ page }) => {
    await seedBookmark({
      url: 'https://long.example.com/post',
      title: 'A long article',
      summary: Array.from({ length: 40 }, (_, n) => `Paragraph ${n + 1} of the summary.`).join(
        '\n\n'
      ),
      shortSummary: 'A long article in short.',
    })
    await page.reload()
    await list(page)
      .getByRole('link', { name: /A long article/ })
      .click()
    await pane(page).getByRole('button', { name: 'Listen', exact: true }).click()
    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

    await pane(page).evaluate((element) => element.scrollTo(0, element.scrollHeight))
    const ask = await pane(page).getByRole('button', { name: 'Ask', exact: true }).boundingBox()
    const barBox = await bar.boundingBox()
    if (!ask || !barBox) throw new Error('missing layout box')
    expect(ask.y + ask.height).toBeLessThanOrEqual(barBox.y)
  })

  test('the page itself does not scroll while audio plays, so the top bar stays put', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /Play unread/ }).click()
    await expect(
      page.getByRole('region', { name: 'Audio player' }).getByRole('button', { name: 'Pause' })
    ).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('a bookmark URL renders the pane when wide and the full page when narrow', async ({
    page,
  }) => {
    await row(page, 2).click()
    await expect(pane(page).getByText('Summary of article 2.')).toBeVisible()

    await page.setViewportSize({ width: 1000, height: 720 })
    await expect(page.getByRole('region', { name: 'Bookmarks' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Back to bookmarks' })).toBeVisible()
    await expect(page.getByText('Summary of article 2.')).toBeVisible()

    await page.setViewportSize({ width: 1280, height: 720 })
    await expect(pane(page).getByText('Summary of article 2.')).toBeVisible()
    await expect(row(page, 2)).toHaveAttribute('aria-current', 'page')
  })

  test('the player bar lines its title up with the list and its controls with the pane', async ({
    page,
  }) => {
    await page.getByRole('button', { name: /Play unread/ }).click()
    const bar = page.getByRole('region', { name: 'Audio player' })
    await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible()

    const listBox = await list(page).boundingBox()
    const titleBox = await bar.getByText(`Article number ${COUNT}`).boundingBox()
    const backBox = await bar.getByRole('button', { name: /^Back \d+ seconds$/ }).boundingBox()
    if (!listBox || !titleBox || !backBox) throw new Error('missing layout box')
    expect(titleBox.x).toBeLessThan(listBox.x + 24)
    expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(listBox.x + listBox.width)
    expect(backBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width)
  })
})
