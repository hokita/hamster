import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../api', () => ({
  api: {
    listBookmarks: vi.fn(),
    createBookmark: vi.fn(),
    generateSummary: vi.fn(),
    setReadState: vi.fn(),
    updateTtsSettings: vi.fn(),
  },
}))
vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }))

import { api } from '../api'
import { sourceRevision } from '../player/queue'
import type { Bookmark, UsageSummary } from '../api'
import BookmarksPage from './BookmarksPage'
import { PlayerContext } from '../player/usePlayer'
import type { PlayerApi } from '../player/usePlayer'
import { INITIAL_SNAPSHOT } from '../player/engine'
import type { ItemEndedListener } from '../player/engine'
import { UsageContext } from '../usage/useUsage'
import type { UsageApi } from '../usage/useUsage'

const usage = {
  month: '2026-12',
  limit: 1_000_000,
  usedChars: 412_380,
  remaining: 587_620,
  percent: 41,
  state: 'ok',
  resetsAt: '2027-01-01T08:00:00.000Z',
} as UsageSummary

function bookmark(id: string, fields: Partial<Bookmark> = {}): Bookmark {
  return {
    id,
    url: `https://${id}.example.com/`,
    title: `Title ${id}`,
    summary: `Summary ${id}.`,
    isRead: false,
    createdAt: '2026-12-19T00:00:00.000Z',
    ...fields,
  }
}

let listeners: ItemEndedListener[]
let player: PlayerApi

function usageApi(enabled = true): UsageApi {
  return {
    usage: enabled ? usage : null,
    enabled,
    refresh: vi.fn(),
    apply: vi.fn(),
    setHardStop: vi.fn(),
    allowPaidThisMonth: vi.fn(),
  }
}

function renderPage(enabled = true) {
  return render(
    <MemoryRouter>
      <UsageContext.Provider value={usageApi(enabled)}>
        <PlayerContext.Provider value={player}>
          <BookmarksPage />
        </PlayerContext.Provider>
      </UsageContext.Provider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  listeners = []
  player = {
    ...INITIAL_SNAPSHOT,
    upNext: 0,
    playQueue: vi.fn(),
    toggle: vi.fn(),
    seekBy: vi.fn(),
    seekTo: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    setRate: vi.fn(),
    retryBlocked: vi.fn(),
    playSavedOnly: vi.fn(),
    stop: vi.fn(),
    onItemEnded: vi.fn((listener: ItemEndedListener) => {
      listeners.push(listener)
      return () => {
        listeners = listeners.filter((l) => l !== listener)
      }
    }),
  }
  vi.mocked(api.setReadState).mockResolvedValue(undefined)
  vi.mocked(api.listBookmarks).mockResolvedValue([
    bookmark('a'),
    bookmark('b', { isRead: true }),
    bookmark('c'),
    bookmark('d', { summary: undefined }),
  ])
})

describe('BookmarksPage read-aloud', () => {
  it('offers to play the unread bookmarks that have a summary', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Play unread (2)' }))
    expect(player.playQueue).toHaveBeenCalledWith(
      [
        {
          id: 'a',
          title: 'Title a',
          host: 'a.example.com',
          lang: 'en',
          rev: sourceRevision('Summary a.'),
        },
        {
          id: 'c',
          title: 'Title c',
          host: 'c.example.com',
          lang: 'en',
          rev: sourceRevision('Summary c.'),
        },
      ],
      0
    )
  })

  it('hides Play unread when read-aloud is off', async () => {
    renderPage(false)
    await screen.findByRole('link', { name: /Title a/ })
    expect(screen.queryByRole('button', { name: /Play unread/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Listen to/ })).not.toBeInTheDocument()
  })

  it('hides Play unread when nothing unread has a summary', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue([bookmark('b', { isRead: true })])
    renderPage()
    await screen.findByRole('link', { name: /Title b/ })
    expect(screen.queryByRole('button', { name: /Play unread/ })).not.toBeInTheDocument()
  })

  it('starts the queue at a row', async () => {
    renderPage()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Listen to Title c on c.example.com' })
    )
    const [items, start] = vi.mocked(player.playQueue).mock.calls[0]
    expect(items.map((item) => item.id)).toEqual(['a', 'c'])
    expect(start).toBe(1)
  })

  it('gives a row one action, Listen; read, open and delete live on the bookmark page', async () => {
    renderPage()
    const title = await screen.findByRole('link', { name: /Title a/ })
    const [row] = screen.getAllByRole('listitem').filter((item) => item.contains(title))

    expect(
      within(row)
        .queryAllByRole('button', { hidden: true })
        .map((button) => button.getAttribute('aria-label'))
    ).toEqual(['Listen to Title a on a.example.com'])
    expect(within(row).queryAllByRole('link', { hidden: true })).toEqual([title])
  })

  it('offers no row button for a bookmark without a summary', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Title d/ })
    expect(
      screen.queryByRole('button', { name: 'Listen to Title d on d.example.com' })
    ).not.toBeInTheDocument()
  })

  it('marks a finished item read', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })
    expect(listeners).toHaveLength(1)

    let handled: boolean | void = false
    act(() => {
      handled = listeners[0]('a')
    })

    expect(handled).toBe(true)
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('a', true))
    expect(screen.getByRole('link', { name: /Title a/ })).toHaveTextContent('Read')
  })

  it('leaves a finished item it does not list to the player', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })
    let handled: boolean | void = true
    act(() => {
      handled = listeners[0]('zzz')
    })
    expect(handled).toBe(false)
    expect(api.setReadState).not.toHaveBeenCalled()
  })
})

describe('BookmarksPage marks a finished item read', () => {
  const rowA = () => screen.getByRole('link', { name: /Title a/ })

  function finish(id: string) {
    act(() => {
      listeners[0](id)
    })
  }

  function addBookmark(url: string) {
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: url } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
  }

  beforeEach(() => {
    vi.mocked(api.listBookmarks).mockResolvedValue([bookmark('a')])
    vi.mocked(api.generateSummary).mockReturnValue(new Promise(() => {}))
  })

  it('marks the row read straight away, before the write settles', async () => {
    let resolveWrite!: () => void
    vi.mocked(api.setReadState).mockReturnValue(
      new Promise<void>((resolve) => {
        resolveWrite = resolve
      })
    )
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })

    finish('a')

    await waitFor(() => expect(rowA()).toHaveTextContent('Read'))
    await act(async () => {
      resolveWrite()
    })
    expect(rowA()).toHaveTextContent('Read')
  })

  it('puts the row back and says so when the write fails', async () => {
    vi.mocked(api.setReadState).mockRejectedValue(new Error('API error: 500'))
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })

    finish('a')

    expect(await screen.findByText('Failed to mark as read.')).toBeInTheDocument()
    expect(rowA()).not.toHaveTextContent('Read')
  })

  it('keeps the flag when a response from a fetch issued before the write lands afterwards', async () => {
    let resolveWrite!: () => void
    vi.mocked(api.setReadState).mockReturnValue(
      new Promise<void>((resolve) => {
        resolveWrite = resolve
      })
    )
    vi.mocked(api.listBookmarks)
      .mockResolvedValueOnce([bookmark('a')])
      .mockResolvedValueOnce([bookmark('a'), bookmark('n')])
    vi.mocked(api.createBookmark).mockResolvedValue(bookmark('n'))
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })

    finish('a')
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('a', true))
    addBookmark('https://n.example.com/')
    await screen.findByRole('link', { name: /Title n/ })

    expect(rowA()).toHaveTextContent('Read')
    await act(async () => {
      resolveWrite()
    })
    expect(rowA()).toHaveTextContent('Read')
  })

  it('keeps a flag a refresh already confirmed when the write then reports failure', async () => {
    let failWrite!: (error: Error) => void
    vi.mocked(api.setReadState).mockReturnValue(
      new Promise<void>((_resolve, reject) => {
        failWrite = reject
      })
    )
    vi.mocked(api.listBookmarks)
      .mockResolvedValueOnce([bookmark('a')])
      .mockResolvedValueOnce([bookmark('a', { isRead: true }), bookmark('n')])
    vi.mocked(api.createBookmark).mockResolvedValue(bookmark('n'))
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })

    finish('a')
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('a', true))
    addBookmark('https://n.example.com/')
    await screen.findByRole('link', { name: /Title n/ })
    await act(async () => {
      failWrite(new Error('API error: 500'))
    })

    expect(rowA()).toHaveTextContent('Read')
    expect(screen.queryByText('Failed to mark as read.')).not.toBeInTheDocument()
  })

  it('believes a fetch issued after the write, even when it disagrees', async () => {
    vi.mocked(api.listBookmarks)
      .mockResolvedValueOnce([bookmark('a')])
      .mockResolvedValue([bookmark('a'), bookmark('n')])
    vi.mocked(api.createBookmark).mockResolvedValue(bookmark('n'))
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })

    finish('a')
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('a', true))
    expect(rowA()).toHaveTextContent('Read')
    addBookmark('https://n.example.com/')
    await screen.findByRole('link', { name: /Title n/ })

    await waitFor(() => expect(rowA()).not.toHaveTextContent('Read'))
  })

  it('lets the server win again once a response agrees with what was stored', async () => {
    vi.mocked(api.listBookmarks)
      .mockResolvedValueOnce([bookmark('a')])
      .mockResolvedValueOnce([bookmark('a', { isRead: true }), bookmark('n')])
      .mockResolvedValue([bookmark('a'), bookmark('n'), bookmark('o')])
    vi.mocked(api.createBookmark)
      .mockResolvedValueOnce(bookmark('n'))
      .mockResolvedValueOnce(bookmark('o'))
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })

    finish('a')
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('a', true))
    addBookmark('https://n.example.com/')
    await screen.findByRole('link', { name: /Title n/ })
    expect(rowA()).toHaveTextContent('Read')
    addBookmark('https://o.example.com/')
    await screen.findByRole('link', { name: /Title o/ })

    await waitFor(() => expect(rowA()).not.toHaveTextContent('Read'))
  })

  it('drops the row out of the Unread filter as soon as it is marked read', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })
    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))

    finish('a')

    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /Title a/ })).not.toBeInTheDocument()
    )
  })

  it('brings the row back into the Unread filter when the write fails', async () => {
    vi.mocked(api.setReadState).mockRejectedValue(new Error('API error: 500'))
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })
    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))

    finish('a')

    expect(await screen.findByText('Failed to mark as read.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Title a/ })).toBeInTheDocument()
  })
})
