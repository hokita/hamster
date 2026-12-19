import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('../usage/format', async () => {
  const actual = await vi.importActual<typeof import('../usage/format')>('../usage/format')
  return { ...actual, viewerTimeZone: () => 'Asia/Tokyo' }
})

import CapDialog from './CapDialog'
import { baseUsage, fakeUsageApi } from './usageTestKit'
import { UsageContext } from '../usage/useUsage'
import { PlayerContext } from '../player/usePlayer'
import type { PlayerApi } from '../player/usePlayer'
import { INITIAL_SNAPSHOT } from '../player/engine'

const blockedItem = {
  item: {
    id: 'b',
    title: 'Five TypeScript narrowing patterns',
    host: 'notes.example.org',
    lang: 'en' as const,
    rev: 'r1',
  },
  index: 1,
  chars: 3980,
  estimateJpy: 19,
}

function fakePlayer(overrides: Partial<PlayerApi> = {}): PlayerApi {
  return {
    ...INITIAL_SNAPSHOT,
    status: 'blocked',
    blocked: blockedItem,
    current: blockedItem.item,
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
    onItemEnded: vi.fn(),
    ...overrides,
  }
}

let visibility: DocumentVisibilityState = 'visible'

beforeEach(() => {
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
})

afterEach(() => {
  vi.restoreAllMocks()
})

function renderDialog(
  player: PlayerApi,
  usage = fakeUsageApi({ ...baseUsage, state: 'over', percent: 100 })
) {
  render(
    <UsageContext.Provider value={usage}>
      <PlayerContext.Provider value={player}>
        <CapDialog />
      </PlayerContext.Provider>
    </UsageContext.Provider>
  )
  return usage
}

describe('CapDialog', () => {
  it('stays closed while nothing is blocked', () => {
    renderDialog(fakePlayer({ blocked: null, status: 'idle' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('explains the cost of the blocked item', () => {
    renderDialog(fakePlayer())
    const dialog = screen.getByRole('dialog', { name: 'Free read-aloud limit reached' })
    expect(dialog).toHaveTextContent(
      '“Five TypeScript narrowing patterns” has no saved audio. Making it sends 3,980 characters ≈ ¥19 at $30 / 1M. Saved audio keeps playing for free.'
    )
  })

  it('allows paid audio, then retries the item once', async () => {
    const player = fakePlayer()
    const usage = renderDialog(player)
    fireEvent.click(screen.getByRole('button', { name: 'Allow paid audio until Jan 1' }))
    await waitFor(() => expect(player.retryBlocked).toHaveBeenCalledTimes(1))
    expect(usage.allowPaidThisMonth).toHaveBeenCalled()
  })

  it('stays open when allowing paid audio fails', async () => {
    const player = fakePlayer()
    const usage = fakeUsageApi({ ...baseUsage, state: 'over', percent: 100 })
    vi.mocked(usage.allowPaidThisMonth).mockRejectedValue(new Error('offline'))
    renderDialog(player, usage)
    fireEvent.click(screen.getByRole('button', { name: 'Allow paid audio until Jan 1' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(player.retryBlocked).not.toHaveBeenCalled()
  })

  it('plays saved audio only', () => {
    const player = fakePlayer()
    renderDialog(player)
    fireEvent.click(screen.getByRole('button', { name: 'Play saved audio only' }))
    expect(player.playSavedOnly).toHaveBeenCalled()
  })

  it('waits until the page is visible again', () => {
    visibility = 'hidden'
    renderDialog(fakePlayer())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    visibility = 'visible'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('closes on Escape without changing the queue', () => {
    const player = fakePlayer()
    renderDialog(player)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(player.playSavedOnly).not.toHaveBeenCalled()
    expect(player.retryBlocked).not.toHaveBeenCalled()
  })
})
