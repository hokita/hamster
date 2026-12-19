import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
vi.mock('../firebase', () => ({ auth: {} }))

import PlayerBar from './PlayerBar'
import { PlayerContext } from '../player/usePlayer'
import type { PlayerApi } from '../player/usePlayer'
import { INITIAL_SNAPSHOT } from '../player/engine'

function fakePlayer(overrides: Partial<PlayerApi> = {}): PlayerApi {
  return {
    ...INITIAL_SNAPSHOT,
    status: 'playing',
    current: {
      id: 'a',
      title: 'From cron to a queue',
      host: 'blog.example.com',
      lang: 'en',
      rev: 'r1',
    },
    index: 0,
    queueLength: 4,
    position: 94,
    duration: 245,
    rate: 1.25,
    upNext: 3,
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

function renderBar(player: PlayerApi) {
  return render(
    <PlayerContext.Provider value={player}>
      <PlayerBar />
    </PlayerContext.Provider>
  )
}

describe('PlayerBar', () => {
  it('renders nothing without a current item', () => {
    const { container } = renderBar(fakePlayer({ current: null, status: 'idle' }))
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the title, the time, the language and what is up next', () => {
    renderBar(fakePlayer())
    expect(screen.getByText('From cron to a queue')).toBeInTheDocument()
    expect(screen.getByText('1:34 / 4:05 · EN summary · Up next: 3')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Playback position' })).toHaveAttribute(
      'aria-valuenow',
      '38'
    )
  })

  it('has controls with accessible names', () => {
    const player = fakePlayer()
    renderBar(player)
    fireEvent.click(screen.getByRole('button', { name: 'Back 15 seconds' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: 'Forward 30 seconds' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Speed 1.25×' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close player' }))
    expect(player.seekBy).toHaveBeenNthCalledWith(1, -15)
    expect(player.toggle).toHaveBeenCalled()
    expect(player.seekBy).toHaveBeenNthCalledWith(2, 30)
    expect(player.next).toHaveBeenCalled()
    expect(player.setRate).toHaveBeenCalledWith(1.5)
    expect(player.stop).toHaveBeenCalled()
  })

  it('offers Play while paused and wraps the speed back to 1×', () => {
    const player = fakePlayer({ status: 'paused', rate: 2 })
    renderBar(player)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Speed 2×' }))
    expect(player.setRate).toHaveBeenCalledWith(1)
  })

  it('says when the audio is being made', () => {
    renderBar(fakePlayer({ status: 'loading', upNext: 0 }))
    expect(screen.getByText('Making audio… · EN summary')).toBeInTheDocument()
  })

  it('says when the queue stopped at the free limit', () => {
    renderBar(fakePlayer({ status: 'blocked', upNext: 2 }))
    expect(screen.getByText('Stopped · this item has no saved audio')).toBeInTheDocument()
  })

  it('shows an error', () => {
    renderBar(fakePlayer({ status: 'error', error: "Couldn't make the audio." }))
    expect(screen.getByText("Couldn't make the audio.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
