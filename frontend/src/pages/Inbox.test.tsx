import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../api', () => ({
  api: {
    listBookmarks: vi.fn(),
    createBookmark: vi.fn(),
    getBookmark: vi.fn(),
    generateSummary: vi.fn(),
    setReadState: vi.fn(),
    deleteBookmark: vi.fn(),
    askQuestion: vi.fn(),
  },
}))
vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }))

import { api } from '../api'
import type { Bookmark } from '../api'
import Inbox from './Inbox'
import { UsageContext } from '../usage/useUsage'
import { fakeUsageApi } from '../components/usageTestKit'
import { setViewportWidth } from '../mediaQueryTestKit'

const first: Bookmark = {
  id: 'b1',
  url: 'https://first.example.com/post',
  title: 'First article',
  summary: 'The first summary.',
  shortSummary: 'First in short.',
  labels: [],
  isRead: false,
  createdAt: '2026-12-27T00:00:00.000Z',
}
const second: Bookmark = {
  ...first,
  id: 'b2',
  url: 'https://second.example.com/post',
  title: 'Second article',
  summary: 'The second summary.',
  shortSummary: 'Second in short.',
}

function LocationProbe() {
  return <output aria-label="Current path">{useLocation().pathname}</output>
}

function renderInbox(at: string) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <UsageContext.Provider value={fakeUsageApi(null)}>
        <Routes>
          <Route element={<Inbox />}>
            <Route path="/" />
            <Route path="/bookmarks/:id" />
          </Route>
        </Routes>
        <LocationProbe />
      </UsageContext.Provider>
    </MemoryRouter>
  )
}

const list = () => screen.getByRole('region', { name: 'Bookmarks' })
const pane = () => screen.getByRole('region', { name: 'Selected bookmark' })
const row = (title: string) => within(list()).getByRole('link', { name: new RegExp(title) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listBookmarks).mockResolvedValue([first, second])
  vi.mocked(api.getBookmark).mockImplementation(async (id) => (id === 'b2' ? second : first))
  vi.mocked(api.setReadState).mockResolvedValue(undefined)
  vi.mocked(api.deleteBookmark).mockResolvedValue(undefined)
})

describe('Inbox at 1024px and wider', () => {
  beforeEach(() => setViewportWidth(1280))

  it('puts one banner with the app name above both panes', async () => {
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')
    const banner = screen.getByRole('banner')

    expect(within(banner).getByText('hamster')).toBeInTheDocument()
    expect(within(banner).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(list()).not.toContainElement(banner)
    expect(pane()).not.toContainElement(banner)
  })

  it('shows the list and the summary at /bookmarks/:id', async () => {
    renderInbox('/bookmarks/b1')

    expect(await within(list()).findByRole('link', { name: /Second article/ })).toBeInTheDocument()
    expect(await within(pane()).findByText('The first summary.')).toBeInTheDocument()
    expect(
      within(pane()).queryByRole('link', { name: 'Back to bookmarks' })
    ).not.toBeInTheDocument()
  })

  it('says nothing is selected at /, and how to add a bookmark', async () => {
    renderInbox('/')

    await within(list()).findByRole('link', { name: /First article/ })
    expect(within(pane()).getByText('No bookmark selected.')).toBeInTheDocument()
    expect(within(pane()).getByText(/paste its URL/)).toBeInTheDocument()
  })

  it('marks the selected row as the current page', async () => {
    renderInbox('/bookmarks/b1')

    await within(pane()).findByText('The first summary.')
    expect(row('First article')).toHaveAttribute('aria-current', 'page')
    expect(row('Second article')).not.toHaveAttribute('aria-current')
  })

  it('keeps the list and its scroll position when another row is selected', async () => {
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')
    const column = list()
    column.scrollTop = 240

    fireEvent.click(row('Second article'))

    expect(await within(pane()).findByText('The second summary.')).toBeInTheDocument()
    expect(list()).toBe(column)
    expect(column.scrollTop).toBe(240)
    expect(api.listBookmarks).toHaveBeenCalledTimes(1)
  })

  it('moves focus to the pane heading once the selected bookmark loads', async () => {
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')

    fireEvent.click(row('Second article'))

    const heading = await within(pane()).findByRole('heading', { level: 1, name: 'Second article' })
    await waitFor(() => expect(heading).toHaveFocus())
  })

  it('updates the row once the pane has saved it as read', async () => {
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')
    vi.mocked(api.listBookmarks).mockResolvedValue([{ ...first, isRead: true }, second])

    fireEvent.click(within(pane()).getByRole('button', { name: /^Mark as read: / }))

    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('b1', true))
    expect(await within(row('First article')).findByText(/Read/)).toBeInTheDocument()
  })

  it('drops a deleted bookmark from the list and empties the pane', async () => {
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')
    vi.mocked(api.listBookmarks).mockResolvedValue([second])

    fireEvent.click(within(pane()).getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: /^Delete / }))

    expect(await within(pane()).findByText('No bookmark selected.')).toBeInTheDocument()
    await waitFor(() =>
      expect(within(list()).queryByRole('link', { name: /First article/ })).not.toBeInTheDocument()
    )
    expect(screen.getByRole('status', { name: 'Current path' })).toHaveTextContent(/^\/$/)
  })

  it('drops a deleted bookmark from the list even after another row was selected mid-delete', async () => {
    let finishDelete: () => void = () => {}
    vi.mocked(api.deleteBookmark).mockReturnValue(
      new Promise<void>((resolve) => {
        finishDelete = resolve
      })
    )
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')
    fireEvent.click(within(pane()).getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: /^Delete / }))

    fireEvent.click(row('Second article'))
    await within(pane()).findByText('The second summary.')
    vi.mocked(api.listBookmarks).mockResolvedValue([second])
    await act(async () => finishDelete())

    await waitFor(() =>
      expect(within(list()).queryByRole('link', { name: /First article/ })).not.toBeInTheDocument()
    )
    expect(within(pane()).getByText('The second summary.')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Current path' })).toHaveTextContent('/bookmarks/b2')
  })
})

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('Inbox: a pane save that finishes after another row is selected', () => {
  beforeEach(() => setViewportWidth(1280))

  async function openFirstThenSelectSecond(start: () => void) {
    renderInbox('/bookmarks/b1')
    await within(pane()).findByText('The first summary.')
    start()
    fireEvent.click(row('Second article'))
    await within(pane()).findByText('The second summary.')
  }

  it('still refreshes the list after a read toggle', async () => {
    const save = deferred<void>()
    vi.mocked(api.setReadState).mockReturnValue(save.promise)
    await openFirstThenSelectSecond(() =>
      fireEvent.click(within(pane()).getByRole('button', { name: /^Mark as read: / }))
    )
    vi.mocked(api.listBookmarks).mockResolvedValue([{ ...first, isRead: true }, second])

    await act(async () => save.resolve())

    expect(await within(row('First article')).findByText(/Read/)).toBeInTheDocument()
    expect(within(pane()).getByText('The second summary.')).toBeInTheDocument()
  })

  it('still refreshes the list after a regeneration', async () => {
    const regeneration = deferred<{ summary: string; shortSummary: string; labels: string[] }>()
    vi.mocked(api.generateSummary).mockReturnValue(regeneration.promise)
    await openFirstThenSelectSecond(() => {
      fireEvent.click(within(pane()).getByRole('button', { name: 'More actions' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Regenerate' }))
    })
    vi.mocked(api.listBookmarks).mockResolvedValue([
      { ...first, summary: 'A new take.', shortSummary: 'New in short.' },
      second,
    ])

    await act(async () =>
      regeneration.resolve({ summary: 'A new take.', shortSummary: 'New in short.', labels: [] })
    )

    expect(await within(list()).findByText('New in short.')).toBeInTheDocument()
    expect(within(pane()).getByText('The second summary.')).toBeInTheDocument()
  })

  it('still refreshes the list after a failed regeneration, which may have saved anyway', async () => {
    const regeneration = deferred<{ summary: string; shortSummary: string; labels: string[] }>()
    vi.mocked(api.generateSummary).mockReturnValue(regeneration.promise)
    await openFirstThenSelectSecond(() => {
      fireEvent.click(within(pane()).getByRole('button', { name: 'More actions' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Regenerate' }))
    })
    vi.mocked(api.listBookmarks).mockResolvedValue([
      { ...first, summary: 'Saved before the error.', shortSummary: 'Saved in short.' },
      second,
    ])

    await act(async () => regeneration.reject(new Error('API error: 504')))

    expect(await within(list()).findByText('Saved in short.')).toBeInTheDocument()
    expect(within(pane()).getByText('The second summary.')).toBeInTheDocument()
  })

  it('still refreshes the list when a summary poll lands after the switch', async () => {
    vi.useFakeTimers()
    try {
      const unsummarized = { ...first, summary: undefined, shortSummary: undefined }
      const polled = deferred<Bookmark>()
      vi.mocked(api.listBookmarks).mockResolvedValue([unsummarized, second])
      vi.mocked(api.getBookmark)
        .mockResolvedValueOnce(unsummarized)
        .mockReturnValueOnce(polled.promise)
        .mockResolvedValue(second)
      renderInbox('/bookmarks/b1')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(within(pane()).getByText('No summary yet.')).toBeInTheDocument()

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000)
      })
      expect(api.getBookmark).toHaveBeenCalledTimes(2)
      fireEvent.click(row('Second article'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(within(pane()).getByText('The second summary.')).toBeInTheDocument()
      vi.mocked(api.listBookmarks).mockResolvedValue([first, second])

      await act(async () => {
        polled.resolve(first)
        await vi.advanceTimersByTimeAsync(0)
      })

      expect(api.listBookmarks).toHaveBeenCalledTimes(2)
      expect(within(list()).getByText('First in short.')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Inbox below 1024px', () => {
  it('shows only the summary at /bookmarks/:id, with a way back', async () => {
    renderInbox('/bookmarks/b1')

    expect(await screen.findByText('The first summary.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to bookmarks' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Bookmarks' })).not.toBeInTheDocument()
    expect(api.listBookmarks).not.toHaveBeenCalled()
  })

  it('shows only the list at /', async () => {
    renderInbox('/')

    expect(await screen.findByRole('link', { name: /First article/ })).toBeInTheDocument()
    expect(screen.queryByText('No bookmark selected.')).not.toBeInTheDocument()
  })

  it('switches to the two-pane layout when widened, without refetching in a loop', async () => {
    renderInbox('/bookmarks/b1')
    await screen.findByText('The first summary.')

    act(() => setViewportWidth(1280))

    expect(await within(pane()).findByText('The first summary.')).toBeInTheDocument()
    await within(list()).findByRole('link', { name: /First article/ })
    expect(api.listBookmarks).toHaveBeenCalledTimes(1)
    expect(api.getBookmark).toHaveBeenCalledTimes(2)
  })
})
