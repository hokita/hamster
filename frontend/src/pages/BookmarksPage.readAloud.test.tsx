import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../api', () => ({
  api: {
    listBookmarks: vi.fn(),
    createBookmark: vi.fn(),
    generateSummary: vi.fn(),
    deleteBookmark: vi.fn(),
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

  it('offers no row button for a bookmark without a summary', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Title d/ })
    expect(
      screen.queryByRole('button', { name: 'Listen to Title d on d.example.com' })
    ).not.toBeInTheDocument()
  })

  it('marks a finished item read through the same path as the check button', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Title a/ })
    expect(listeners).toHaveLength(1)

    let handled: boolean | void = false
    act(() => {
      handled = listeners[0]('a')
    })

    expect(handled).toBe(true)
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('a', true))
    expect(
      screen.getByRole('button', { name: 'Mark Title a on a.example.com as unread' })
    ).toBeInTheDocument()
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
