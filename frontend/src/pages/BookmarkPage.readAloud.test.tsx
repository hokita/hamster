import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('../api', () => ({
  api: {
    getBookmark: vi.fn(),
    generateSummary: vi.fn(),
    deleteBookmark: vi.fn(),
    setReadState: vi.fn(),
    askQuestion: vi.fn(),
  },
}))
vi.mock('../firebase', () => ({ auth: {} }))

import { api } from '../api'
import { sourceRevision } from '../player/queue'
import type { Bookmark } from '../api'
import { makeUsageSummary } from '../testing/fixtures'
import BookmarkPage from './BookmarkPage'
import { PlayerContext } from '../player/usePlayer'
import type { PlayerApi } from '../player/usePlayer'
import { INITIAL_SNAPSHOT } from '../player/engine'
import type { ItemEndedListener } from '../player/engine'
import { UsageContext } from '../usage/useUsage'
import type { UsageApi } from '../usage/useUsage'

const english: Bookmark = {
  id: 'b1',
  url: 'https://blog.example.com/post',
  title: 'From cron to a queue',
  summary: 'An English summary of the article.',
  labels: [],
  isRead: false,
  createdAt: '2026-12-19T00:00:00.000Z',
}

let listeners: ItemEndedListener[]
let player: PlayerApi

function renderPage(bookmark: Bookmark, enabled = true) {
  vi.mocked(api.getBookmark).mockResolvedValue(bookmark)
  const usage: UsageApi = {
    usage: enabled ? makeUsageSummary({ percent: 1 }) : null,
    enabled,
    refresh: vi.fn(),
    apply: vi.fn(),
    setHardStop: vi.fn(),
    allowPaidThisMonth: vi.fn(),
  }
  return render(
    <MemoryRouter initialEntries={[`/bookmarks/${bookmark.id}`]}>
      <UsageContext.Provider value={usage}>
        <PlayerContext.Provider value={player}>
          <Routes>
            <Route path="/bookmarks/:id" element={<BookmarkPage />} />
          </Routes>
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
})

describe('BookmarkPage read-aloud', () => {
  it('plays an English summary in English', async () => {
    renderPage(english)
    fireEvent.click(await screen.findByRole('button', { name: 'Listen' }))
    expect(player.playQueue).toHaveBeenCalledWith(
      [
        {
          id: 'b1',
          title: 'From cron to a queue',
          host: 'blog.example.com',
          lang: 'en',
          rev: sourceRevision('An English summary of the article.'),
        },
      ],
      0
    )
    expect(screen.queryByRole('radiogroup', { name: 'Summary language' })).not.toBeInTheDocument()
  })

  it('puts Listen, the language switch, Mark as read and More in one action bar', async () => {
    renderPage({ ...english, summaryTranslation: '日本語の要約です。' })
    const bar = await screen.findByRole('group', { name: 'Summary actions' })

    expect([...bar.querySelectorAll('button')].map((control) => control.textContent)).toEqual([
      'Listen',
      'English',
      '日本語',
      'Mark as read',
      '',
    ])
    expect(within(bar).getByRole('button', { name: 'More actions' })).toHaveAttribute(
      'aria-haspopup',
      'menu'
    )
  })

  it('switches the shown summary and the Listen language together', async () => {
    renderPage({ ...english, summaryTranslation: '日本語の要約です。' })
    const japanese = await screen.findByRole('radio', { name: '日本語' })
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(japanese)

    expect(screen.getByText('日本語の要約です。')).toBeInTheDocument()
    expect(screen.queryByText('An English summary of the article.')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
    expect(vi.mocked(player.playQueue).mock.calls[0][0][0]).toMatchObject({
      lang: 'ja',
      rev: sourceRevision('日本語の要約です。'),
    })
  })

  it('keeps the switch when read-aloud is off, because it still picks the shown language', async () => {
    renderPage({ ...english, summaryTranslation: '日本語の要約です。' }, false)
    fireEvent.click(await screen.findByRole('radio', { name: '日本語' }))

    expect(screen.queryByRole('button', { name: 'Listen' })).not.toBeInTheDocument()
    expect(screen.getByText('日本語の要約です。')).toBeInTheDocument()
  })

  it('reads a Japanese summary in Japanese, with no switch', async () => {
    renderPage({ ...english, summary: 'SQLite の WAL モードについての要約です。' })
    fireEvent.click(await screen.findByRole('button', { name: 'Listen' }))

    expect(vi.mocked(player.playQueue).mock.calls[0][0][0]).toMatchObject({ lang: 'ja' })
    expect(screen.queryByRole('radiogroup', { name: 'Summary language' })).not.toBeInTheDocument()
  })

  it('pauses the item it is already playing', async () => {
    player = {
      ...player,
      status: 'playing',
      current: {
        id: 'b1',
        title: 'From cron to a queue',
        host: 'blog.example.com',
        lang: 'en',
        rev: sourceRevision('An English summary of the article.'),
      },
    }
    renderPage(english)
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    expect(player.toggle).toHaveBeenCalled()
    expect(player.playQueue).not.toHaveBeenCalled()
  })

  it('leaves the current audio playing when the language is switched', async () => {
    player = {
      ...player,
      status: 'playing',
      current: {
        id: 'b1',
        title: 'From cron to a queue',
        host: 'blog.example.com',
        lang: 'en',
        rev: sourceRevision('An English summary of the article.'),
      },
    }
    renderPage({ ...english, summaryTranslation: '日本語の要約です。' })
    await screen.findByRole('button', { name: 'Pause' })

    fireEvent.click(screen.getByRole('radio', { name: '日本語' }))

    expect(screen.getByRole('button', { name: 'Listen' })).toBeInTheDocument()
    expect(player.toggle).not.toHaveBeenCalled()
    expect(player.stop).not.toHaveBeenCalled()
  })

  it('plays the regenerated summary instead of resuming the old audio', async () => {
    player = {
      ...player,
      status: 'paused',
      current: {
        id: 'b1',
        title: 'From cron to a queue',
        host: 'blog.example.com',
        lang: 'en',
        rev: sourceRevision('The summary before it was regenerated.'),
      },
    }
    renderPage(english)
    fireEvent.click(await screen.findByRole('button', { name: 'Listen' }))
    expect(player.toggle).not.toHaveBeenCalled()
    expect(vi.mocked(player.playQueue).mock.calls[0][0][0].rev).toBe(
      sourceRevision('An English summary of the article.')
    )
  })

  it('hides the listen controls without a summary or when read-aloud is off', async () => {
    const { unmount } = renderPage({ ...english, summary: undefined })
    await screen.findByText('No summary yet.')
    expect(screen.queryByRole('button', { name: 'Listen' })).not.toBeInTheDocument()
    unmount()
    renderPage(english, false)
    await screen.findByText('An English summary of the article.')
    expect(screen.queryByRole('button', { name: 'Listen' })).not.toBeInTheDocument()
  })

  it('marks this bookmark read when its audio ends', async () => {
    renderPage(english)
    await screen.findByRole('button', { name: 'Listen' })
    let handled: boolean | void = false
    act(() => {
      handled = listeners[0]('b1')
    })
    expect(handled).toBe(true)
    await waitFor(() => expect(api.setReadState).toHaveBeenCalledWith('b1', true))
  })

  it('leaves other bookmarks to the player', async () => {
    renderPage(english)
    await screen.findByRole('button', { name: 'Listen' })
    let handled: boolean | void = true
    act(() => {
      handled = listeners[0]('other')
    })
    expect(handled).toBe(false)
  })
})
