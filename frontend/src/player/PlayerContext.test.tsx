import { StrictMode, useEffect } from 'react'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'

vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ApiError: actual.ApiError,
    api: { createAudio: vi.fn(), setReadState: vi.fn() },
  }
})

import { api, ApiError } from '../api'
import type { AudioResult, UsageSummary } from '../api'
import { PlayerProvider } from './PlayerContext'
import { usePlayer } from './usePlayer'
import type { PlayerApi } from './usePlayer'
import type { QueueItem } from './types'

const usage = { month: '2026-12', percent: 41, state: 'ok' } as UsageSummary

const items: QueueItem[] = [
  { id: 'a', title: 'Alpha', host: 'a.example', lang: 'en', rev: 'a1' },
  { id: 'b', title: 'Beta', host: 'b.example', lang: 'ja', rev: 'b1' },
  { id: 'c', title: 'Gamma', host: 'c.example', lang: 'en', rev: 'c1' },
]

function audioResult(id: string, expiresInMs = 3_600_000): AudioResult {
  return {
    url: `https://signed/${id}.mp3`,
    durationSec: 100,
    expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    usage,
  }
}

function capError(chars = 3490) {
  return new ApiError(409, 'free_tier_cap', {
    code: 'free_tier_cap',
    chars,
    estimateJpy: 17,
    usage: { ...usage, state: 'over', percent: 100 },
  })
}

let player: PlayerApi
function Probe({ onReady }: { onReady: (value: PlayerApi) => void }) {
  const value = usePlayer()
  useEffect(() => onReady(value))
  return (
    <div>
      <span data-testid="status">{value.status}</span>
      <span data-testid="current">{value.current?.id ?? 'none'}</span>
    </div>
  )
}

function audioEl(): HTMLAudioElement {
  const audio = document.querySelector('audio')
  if (!audio) throw new Error('no audio element')
  return audio
}

const onUsage = vi.fn()
let play: ReturnType<typeof vi.spyOn>

function installMediaSession() {
  const handlers = new Map<string, MediaSessionActionHandler | null>()
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: {
      metadata: null,
      playbackState: 'none',
      setActionHandler: (name: string, handler: MediaSessionActionHandler | null) =>
        handlers.set(name, handler),
      setPositionState: () => undefined,
    },
  })
  vi.stubGlobal(
    'MediaMetadata',
    class {
      constructor(readonly init: unknown) {}
    }
  )
  return handlers
}

function renderPlayer() {
  return render(
    <PlayerProvider onUsage={onUsage}>
      <Probe
        onReady={(value) => {
          player = value
        }}
      />
    </PlayerProvider>
  )
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
  })
}

function fire(type: string) {
  act(() => {
    audioEl().dispatchEvent(new Event(type))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
  vi.mocked(api.createAudio).mockImplementation(async (id: string) => audioResult(id))
  vi.mocked(api.setReadState).mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaSession')
})

describe('PlayerProvider', () => {
  it('keeps one audio element across route changes', async () => {
    function Nav() {
      const navigate = useNavigate()
      return <button onClick={() => navigate('/b')}>go</button>
    }
    render(
      <MemoryRouter initialEntries={['/a']}>
        <PlayerProvider>
          <Routes>
            <Route path="/a" element={<Nav />} />
            <Route path="/b" element={<p>page b</p>} />
          </Routes>
        </PlayerProvider>
      </MemoryRouter>
    )
    const before = audioEl()
    fireEvent.click(screen.getByText('go'))
    expect(screen.getByText('page b')).toBeInTheDocument()
    expect(audioEl()).toBe(before)
    expect(document.querySelectorAll('audio')).toHaveLength(1)
  })

  it('plays the first item of a queue', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()

    expect(api.createAudio).toHaveBeenCalledWith('a', 'en', undefined)
    expect(audioEl().src).toBe('https://signed/a.mp3')
    expect(play).toHaveBeenCalled()
    expect(onUsage).toHaveBeenCalledWith(usage)
    fire('playing')
    expect(screen.getByTestId('status')).toHaveTextContent('playing')
    expect(player.upNext).toBe(2)
  })

  it('prefetches the next item on play start', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    expect(api.createAudio).toHaveBeenCalledTimes(1)

    fire('playing')
    await flush()

    expect(api.createAudio).toHaveBeenCalledTimes(2)
    expect(api.createAudio).toHaveBeenLastCalledWith('b', 'ja', undefined)
  })

  it('advances synchronously on ended with a prefetched url', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('playing')
    await flush()
    play.mockClear()

    let srcInHandler = ''
    let playsInHandler = 0
    const audio = audioEl()
    audio.addEventListener('ended', () => {
      srcInHandler = audio.src
      playsInHandler = play.mock.calls.length
    })
    fire('ended')

    expect(srcInHandler).toBe('https://signed/b.mp3')
    expect(playsInHandler).toBe(1)
    expect(api.createAudio).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('current')).toHaveTextContent('b')
  })

  it('marks the ended item read through a page listener', async () => {
    renderPlayer()
    const listener = vi.fn(() => true)
    act(() => {
      player.onItemEnded(listener)
      player.playQueue(items, 0)
    })
    await flush()
    fire('ended')
    await flush()

    expect(listener).toHaveBeenCalledWith('a')
    expect(api.setReadState).not.toHaveBeenCalled()
  })

  it('marks the ended item read itself when no page handles it', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('ended')
    await flush()

    expect(api.setReadState).toHaveBeenCalledWith('a', true)
  })

  it('keeps the playback rate across items', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    act(() => player.setRate(1.5))
    expect(audioEl().playbackRate).toBe(1.5)
    fire('playing')
    await flush()
    fire('ended')

    expect(audioEl().src).toBe('https://signed/b.mp3')
    expect(audioEl().playbackRate).toBe(1.5)
    expect(audioEl().defaultPlaybackRate).toBe(1.5)
    expect(player.rate).toBe(1.5)
  })

  it('refreshes an expired url on error and keeps position', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    const audio = audioEl()
    audio.currentTime = 42
    vi.mocked(api.createAudio).mockResolvedValueOnce({
      ...audioResult('a'),
      url: 'https://signed/a-fresh.mp3',
    })

    fire('error')
    await flush()

    expect(audio.src).toBe('https://signed/a-fresh.mp3')
    fire('loadedmetadata')
    expect(audio.currentTime).toBe(42)
    expect(play).toHaveBeenCalled()
  })

  it('gives up after a second error on the same item', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('error')
    await flush()
    fire('error')
    await flush()

    expect(screen.getByTestId('status')).toHaveTextContent('error')
    expect(api.createAudio).toHaveBeenCalledTimes(2)
  })

  it('starts a regenerated summary from the beginning', async () => {
    localStorage.setItem('hamster.tts.pos.a.en.a1', '61')
    renderPlayer()
    act(() => player.playQueue([{ ...items[0], rev: 'a2' }], 0))
    await flush()
    fire('loadedmetadata')

    expect(audioEl().currentTime).toBe(0)
  })

  it('resumes a saved position', async () => {
    localStorage.setItem('hamster.tts.pos.a.en.a1', '61')
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('loadedmetadata')

    expect(audioEl().currentTime).toBe(61)
  })

  it('skips an item without text in its language', async () => {
    vi.mocked(api.createAudio).mockImplementation(async (id: string) => {
      if (id === 'a') throw new ApiError(409, 'no_source')
      return audioResult(id)
    })
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()

    expect(screen.getByTestId('current')).toHaveTextContent('b')
    expect(audioEl().src).toBe('https://signed/b.mp3')
  })

  it('blocks at the cap and resumes when paid audio is allowed', async () => {
    vi.mocked(api.createAudio).mockRejectedValueOnce(capError())
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()

    expect(screen.getByTestId('status')).toHaveTextContent('blocked')
    expect(player.blocked).toMatchObject({ item: items[0], chars: 3490, estimateJpy: 17 })
    expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({ state: 'over' }))

    act(() => player.retryBlocked())
    await flush()

    expect(player.blocked).toBeNull()
    expect(audioEl().src).toBe('https://signed/a.mp3')
  })

  it('asks only for saved audio after the cap and skips items without it', async () => {
    vi.mocked(api.createAudio).mockImplementation(async (id, _lang, options) => {
      if (!options?.savedOnly) throw capError()
      if (id === 'c') return audioResult(id)
      throw new ApiError(409, 'not_saved')
    })
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    expect(player.blocked?.item.id).toBe('a')

    act(() => player.playSavedOnly())
    await flush()

    expect(screen.getByTestId('current')).toHaveTextContent('c')
    expect(player.blocked).toBeNull()
    expect(api.createAudio).toHaveBeenCalledWith('b', 'ja', { savedOnly: true })
    expect(api.createAudio).toHaveBeenCalledWith('c', 'en', { savedOnly: true })
  })

  it('prefetches in saved-only mode with savedOnly too', async () => {
    vi.mocked(api.createAudio).mockImplementation(async (id, _lang, options) => {
      if (!options?.savedOnly) throw capError()
      return audioResult(id)
    })
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    act(() => player.playSavedOnly())
    await flush()
    fire('playing')
    await flush()

    expect(api.createAudio).toHaveBeenLastCalledWith('c', 'en', { savedOnly: true })
  })

  it('ends the queue when no later item has saved audio', async () => {
    vi.mocked(api.createAudio).mockImplementation(async (_id, _lang, options) => {
      throw options?.savedOnly ? new ApiError(409, 'not_saved') : capError()
    })
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    act(() => player.playSavedOnly())
    await flush()

    expect(screen.getByTestId('status')).toHaveTextContent('idle')
  })

  it('goes back to normal requests on a new queue', async () => {
    vi.mocked(api.createAudio).mockImplementation(async (id, _lang, options) => {
      if (!options?.savedOnly && id === 'a') throw capError()
      return audioResult(id)
    })
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    act(() => player.playSavedOnly())
    await flush()
    vi.mocked(api.createAudio).mockClear()

    act(() => player.playQueue([items[2]], 0))
    await flush()

    expect(api.createAudio).toHaveBeenCalledWith('c', 'en', undefined)
  })

  it('stops the queue on free_tier_cap from a prefetch without retrying', async () => {
    vi.mocked(api.createAudio).mockImplementation(async (id: string) => {
      if (id === 'b') throw capError()
      return audioResult(id)
    })
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('playing')
    await flush()
    fire('ended')
    await flush()

    expect(screen.getByTestId('status')).toHaveTextContent('blocked')
    expect(player.blocked?.item.id).toBe('b')
    expect(vi.mocked(api.createAudio).mock.calls.filter(([id]) => id === 'b')).toHaveLength(1)
  })

  it('ends the queue after the last item', async () => {
    renderPlayer()
    act(() => player.playQueue([items[0]], 0))
    await flush()
    fire('ended')
    await flush()

    expect(screen.getByTestId('status')).toHaveTextContent('idle')
    expect(screen.getByTestId('current')).toHaveTextContent('none')
  })

  it('seeks by an offset within the audio', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    const audio = audioEl()
    Object.defineProperty(audio, 'duration', { value: 100, configurable: true })
    audio.currentTime = 10
    act(() => player.seekBy(-15))
    expect(audio.currentTime).toBe(0)
    act(() => player.seekBy(30))
    expect(audio.currentTime).toBe(30)
  })

  it('moves to the next item on demand', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    act(() => player.next())
    await flush()

    expect(screen.getByTestId('current')).toHaveTextContent('b')
  })

  it('reuses the resolved url when the same summary is played again', async () => {
    renderPlayer()
    act(() => player.playQueue([items[0]], 0))
    await flush()
    act(() => player.playQueue([{ ...items[0] }], 0))
    await flush()

    expect(api.createAudio).toHaveBeenCalledTimes(1)
    expect(audioEl().src).toBe('https://signed/a.mp3')
  })

  it('resolves a fresh url after the summary was regenerated', async () => {
    renderPlayer()
    act(() => player.playQueue([items[0]], 0))
    await flush()
    vi.mocked(api.createAudio).mockResolvedValueOnce({
      ...audioResult('a'),
      url: 'https://signed/a-regenerated.mp3',
    })

    act(() => player.playQueue([{ ...items[0], rev: 'a2' }], 0))
    await flush()

    expect(api.createAudio).toHaveBeenCalledTimes(2)
    expect(audioEl().src).toBe('https://signed/a-regenerated.mp3')
  })

  it('pauses the outgoing audio when moving on before the next url is ready', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    vi.mocked(api.createAudio).mockImplementation(() => new Promise<AudioResult>(() => undefined))
    const pause = vi.mocked(HTMLMediaElement.prototype.pause)
    pause.mockClear()

    act(() => player.next())
    await flush()

    expect(pause).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('current')).toHaveTextContent('b')
    expect(screen.getByTestId('status')).toHaveTextContent('loading')
  })

  it('pauses the audio when Next is pressed on the last item', async () => {
    renderPlayer()
    act(() => player.playQueue([items[0]], 0))
    await flush()
    fire('playing')
    const pause = vi.mocked(HTMLMediaElement.prototype.pause)
    pause.mockClear()

    act(() => player.next())
    await flush()

    expect(pause).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('status')).toHaveTextContent('idle')
    expect(screen.getByTestId('current')).toHaveTextContent('none')
  })

  it('pauses the audio when the lock-screen next track is pressed on the last item', async () => {
    const handlers = installMediaSession()
    renderPlayer()
    act(() => player.playQueue([items[0]], 0))
    await flush()
    fire('playing')
    const pause = vi.mocked(HTMLMediaElement.prototype.pause)
    pause.mockClear()

    act(() => handlers.get('nexttrack')?.({ action: 'nexttrack' }))
    await flush()

    expect(pause).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('current')).toHaveTextContent('none')
  })

  it('unbinds the lock-screen controls while the next item is loading', async () => {
    const handlers = installMediaSession()
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('playing')
    vi.mocked(api.createAudio).mockImplementation(() => new Promise<AudioResult>(() => undefined))

    act(() => player.next())
    await flush()

    expect(handlers.get('play')).toBeNull()
    expect(handlers.get('nexttrack')).toBeNull()
  })

  it('does not resume the outgoing summary from a stale lock-screen play', async () => {
    const handlers = installMediaSession()
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('playing')
    const stalePlay = handlers.get('play')
    vi.mocked(api.createAudio).mockImplementation(() => new Promise<AudioResult>(() => undefined))
    act(() => player.next())
    await flush()
    play.mockClear()

    act(() => stalePlay?.({ action: 'play' }))

    expect(play).not.toHaveBeenCalled()
  })

  it('does not resume the outgoing summary after the next item blocks at the cap', async () => {
    const handlers = installMediaSession()
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    fire('playing')
    const stalePlay = handlers.get('play')
    vi.mocked(api.createAudio).mockRejectedValue(capError())
    act(() => player.next())
    await flush()
    play.mockClear()

    act(() => stalePlay?.({ action: 'play' }))
    act(() => player.toggle())

    expect(screen.getByTestId('status')).toHaveTextContent('blocked')
    expect(play).not.toHaveBeenCalled()
  })

  it('pauses the outgoing audio when the next item hits the cap', async () => {
    renderPlayer()
    act(() => player.playQueue(items, 0))
    await flush()
    vi.mocked(api.createAudio).mockRejectedValue(capError())
    const pause = vi.mocked(HTMLMediaElement.prototype.pause)
    pause.mockClear()

    act(() => player.next())
    await flush()

    expect(pause).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('status')).toHaveTextContent('blocked')
  })

  describe('lifecycle', () => {
    function deferredAudio() {
      let resolveAudio!: (value: AudioResult) => void
      const promise = new Promise<AudioResult>((res) => {
        resolveAudio = res
      })
      return { promise, resolveAudio }
    }

    it('tears everything down when the player unmounts, as on sign-out', async () => {
      const handlers = installMediaSession()
      const { unmount } = renderPlayer()
      act(() => player.playQueue(items, 0))
      await flush()
      fire('playing')
      const audio = audioEl()
      const session = navigator.mediaSession
      const pause = vi.mocked(HTMLMediaElement.prototype.pause)
      pause.mockClear()
      play.mockClear()

      unmount()

      expect(pause).toHaveBeenCalled()
      expect(audio.getAttribute('src')).toBeNull()
      expect(handlers.get('play')).toBeNull()
      expect(session.metadata).toBeNull()
      handlers.get('play')?.({ action: 'play' })
      expect(play).not.toHaveBeenCalled()
    })

    it('ignores a resolve that arrives after the player unmounted', async () => {
      const pending = deferredAudio()
      vi.mocked(api.createAudio).mockReturnValue(pending.promise)
      const { unmount } = renderPlayer()
      act(() => player.playQueue(items, 0))
      await flush()
      const audio = audioEl()
      unmount()
      play.mockClear()
      onUsage.mockClear()

      pending.resolveAudio(audioResult('a'))
      await flush()

      expect(play).not.toHaveBeenCalled()
      expect(onUsage).not.toHaveBeenCalled()
      expect(audio.src).not.toBe('https://signed/a.mp3')
    })

    it('ignores a prefetch that arrives after the player unmounted', async () => {
      const { unmount } = renderPlayer()
      act(() => player.playQueue(items, 0))
      await flush()
      const pending = deferredAudio()
      vi.mocked(api.createAudio).mockReturnValue(pending.promise)
      fire('playing')
      unmount()
      onUsage.mockClear()

      pending.resolveAudio(audioResult('b'))
      await flush()

      expect(onUsage).not.toHaveBeenCalled()
    })

    it('writes no resume position after the player unmounted', async () => {
      const { unmount } = renderPlayer()
      act(() => player.playQueue(items, 0))
      await flush()
      fire('playing')
      const audio = audioEl()
      unmount()
      localStorage.clear()

      audio.dispatchEvent(new Event('timeupdate'))
      audio.dispatchEvent(new Event('pause'))

      expect(localStorage.length).toBe(0)
    })

    it('works after a StrictMode double mount', async () => {
      render(
        <StrictMode>
          <PlayerProvider onUsage={onUsage}>
            <Probe
              onReady={(value) => {
                player = value
              }}
            />
          </PlayerProvider>
        </StrictMode>
      )
      act(() => player.playQueue(items, 0))
      await flush()
      fire('playing')

      expect(document.querySelectorAll('audio')).toHaveLength(1)
      expect(audioEl().src).toBe('https://signed/a.mp3')
      expect(screen.getByTestId('status')).toHaveTextContent('playing')
    })

    it('unloads the outgoing summary while the next item is loading', async () => {
      renderPlayer()
      act(() => player.playQueue(items, 0))
      await flush()
      vi.mocked(api.createAudio).mockImplementation(() => new Promise<AudioResult>(() => undefined))

      act(() => player.next())
      await flush()

      expect(audioEl().getAttribute('src')).toBeNull()
    })

    it('unloads the audio when the queue ends', async () => {
      renderPlayer()
      act(() => player.playQueue([items[0]], 0))
      await flush()
      act(() => player.stop())

      expect(audioEl().getAttribute('src')).toBeNull()
    })
  })
})
