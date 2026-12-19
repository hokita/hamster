import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bindMediaSession } from './mediaSession'

type Handler = ((details: { seekTime?: number; seekOffset?: number }) => void) | null

let handlers: Map<string, Handler>
let session: {
  metadata: unknown
  setActionHandler: ReturnType<typeof vi.fn>
  setPositionState: ReturnType<typeof vi.fn>
  playbackState: string
}

class FakeMediaMetadata {
  constructor(readonly init: unknown) {}
}

const item = {
  id: 'b1',
  title: 'From cron to a queue',
  host: 'blog.example.com',
  lang: 'en' as const,
  rev: 'r1',
}

function actions() {
  return {
    play: vi.fn(),
    pause: vi.fn(),
    seekBy: vi.fn(),
    seekTo: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
  }
}

beforeEach(() => {
  handlers = new Map()
  session = {
    metadata: null,
    playbackState: 'none',
    setActionHandler: vi.fn((name: string, handler: Handler) => handlers.set(name, handler)),
    setPositionState: vi.fn(),
  }
  vi.stubGlobal('MediaMetadata', FakeMediaMetadata)
  Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaSession')
})

describe('bindMediaSession', () => {
  it('sets the title, the host as artist and the app icon as artwork', () => {
    const audio = document.createElement('audio')
    bindMediaSession(audio, item, actions())
    expect((session.metadata as FakeMediaMetadata).init).toEqual({
      title: 'From cron to a queue',
      artist: 'blog.example.com',
      album: 'hamster',
      artwork: [{ src: '/web-app-manifest-512x512.png', sizes: '512x512', type: 'image/png' }],
    })
  })

  it('registers handlers only after playback starts', () => {
    const audio = document.createElement('audio')
    bindMediaSession(audio, item, actions())
    expect(handlers.size).toBe(0)
    audio.dispatchEvent(new Event('playing'))
    expect([...handlers.keys()].sort()).toEqual([
      'nexttrack',
      'pause',
      'play',
      'previoustrack',
      'seekbackward',
      'seekforward',
      'seekto',
    ])
  })

  it('seeks back 15 seconds and forward 30 by default', () => {
    const audio = document.createElement('audio')
    const a = actions()
    bindMediaSession(audio, item, a)
    audio.dispatchEvent(new Event('playing'))
    handlers.get('seekbackward')?.({})
    handlers.get('seekforward')?.({})
    handlers.get('seekto')?.({ seekTime: 42 })
    handlers.get('nexttrack')?.({})
    expect(a.seekBy).toHaveBeenNthCalledWith(1, -15)
    expect(a.seekBy).toHaveBeenNthCalledWith(2, 30)
    expect(a.seekTo).toHaveBeenCalledWith(42)
    expect(a.next).toHaveBeenCalled()
  })

  it('reports the position while playing', () => {
    const audio = document.createElement('audio')
    Object.defineProperty(audio, 'duration', { value: 245 })
    Object.defineProperty(audio, 'currentTime', { value: 94, writable: true })
    bindMediaSession(audio, item, actions())
    audio.dispatchEvent(new Event('playing'))
    expect(session.setPositionState).toHaveBeenCalledWith({
      duration: 245,
      position: 94,
      playbackRate: 1,
    })
  })

  it('removes the handlers and the now-playing info on cleanup', () => {
    const audio = document.createElement('audio')
    const unbind = bindMediaSession(audio, item, actions())
    audio.dispatchEvent(new Event('playing'))
    unbind()
    expect([...handlers.values()].every((h) => h === null)).toBe(true)
    expect(session.metadata).toBeNull()
    expect(session.playbackState).toBe('none')
  })

  it('clears the now-playing info even before playback started', () => {
    const audio = document.createElement('audio')
    const unbind = bindMediaSession(audio, item, actions())
    unbind()
    expect(session.metadata).toBeNull()
  })

  it('does nothing without the Media Session API', () => {
    Reflect.deleteProperty(navigator, 'mediaSession')
    const audio = document.createElement('audio')
    const unbind = bindMediaSession(audio, item, actions())
    audio.dispatchEvent(new Event('playing'))
    expect(() => unbind()).not.toThrow()
  })
})
