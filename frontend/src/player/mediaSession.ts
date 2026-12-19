import type { QueueItem } from './types'

export const SEEK_BACK_SEC = 15
export const SEEK_FORWARD_SEC = 30

export interface MediaActions {
  play: () => void
  pause: () => void
  seekBy: (sec: number) => void
  seekTo: (sec: number) => void
  next: () => void
  previous: () => void
}

function mediaSession(): MediaSession | null {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator
    ? navigator.mediaSession
    : null
}

function reportPosition(session: MediaSession, audio: HTMLAudioElement): void {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return
  try {
    session.setPositionState({
      duration: audio.duration,
      position: Math.min(audio.currentTime, audio.duration),
      playbackRate: audio.playbackRate || 1,
    })
  } catch {
    return
  }
}

export function bindMediaSession(
  audio: HTMLAudioElement,
  item: QueueItem,
  actions: MediaActions
): () => void {
  const session = mediaSession()
  if (!session) return () => undefined

  session.metadata = new MediaMetadata({
    title: item.title,
    artist: item.host,
    album: 'hamster',
    artwork: [{ src: '/web-app-manifest-512x512.png', sizes: '512x512', type: 'image/png' }],
  })

  const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => actions.play()],
    ['pause', () => actions.pause()],
    ['seekbackward', (details) => actions.seekBy(-(details.seekOffset ?? SEEK_BACK_SEC))],
    ['seekforward', (details) => actions.seekBy(details.seekOffset ?? SEEK_FORWARD_SEC)],
    [
      'seekto',
      (details) => {
        if (details.seekTime !== undefined) actions.seekTo(details.seekTime)
      },
    ],
    ['nexttrack', () => actions.next()],
    ['previoustrack', () => actions.previous()],
  ]

  let registered = false
  function onPlaying() {
    if (!session) return
    if (!registered) {
      registered = true
      for (const [action, handler] of handlers) {
        try {
          session.setActionHandler(action, handler)
        } catch {
          continue
        }
      }
    }
    session.playbackState = 'playing'
    reportPosition(session, audio)
  }
  function onPause() {
    if (session) session.playbackState = 'paused'
  }
  function onPosition() {
    if (session) reportPosition(session, audio)
  }

  audio.addEventListener('playing', onPlaying)
  audio.addEventListener('pause', onPause)
  audio.addEventListener('seeked', onPosition)
  audio.addEventListener('ratechange', onPosition)
  audio.addEventListener('durationchange', onPosition)

  return () => {
    audio.removeEventListener('playing', onPlaying)
    audio.removeEventListener('pause', onPause)
    audio.removeEventListener('seeked', onPosition)
    audio.removeEventListener('ratechange', onPosition)
    audio.removeEventListener('durationchange', onPosition)
    session.metadata = null
    session.playbackState = 'none'
    if (!registered) return
    for (const [action] of handlers) {
      try {
        session.setActionHandler(action, null)
      } catch {
        continue
      }
    }
  }
}
