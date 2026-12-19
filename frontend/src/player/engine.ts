import { api, ApiError } from '../api'
import type { CapDetails, UsageSummary } from '../api'
import { bindMediaSession } from './mediaSession'
import { clearPosition, loadPosition, savePosition } from './resume'
import type { QueueItem } from './types'

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error' | 'blocked'
export type PlaybackRate = 1 | 1.25 | 1.5 | 1.75 | 2

export const PLAYBACK_RATES: PlaybackRate[] = [1, 1.25, 1.5, 1.75, 2]

export interface BlockedItem {
  item: QueueItem
  index: number
  chars: number
  estimateJpy: number
}

export interface PlayerSnapshot {
  status: PlayerStatus
  current: QueueItem | null
  index: number
  queueLength: number
  position: number
  duration: number
  rate: PlaybackRate
  blocked: BlockedItem | null
  error: string | null
}

export const INITIAL_SNAPSHOT: PlayerSnapshot = {
  status: 'idle',
  current: null,
  index: -1,
  queueLength: 0,
  position: 0,
  duration: 0,
  rate: 1,
  blocked: null,
  error: null,
}

export type ItemEndedListener = (id: string) => boolean | void

export interface PlayerActions {
  playQueue(items: QueueItem[], start: number): void
  toggle(): void
  seekBy(sec: number): void
  seekTo(sec: number): void
  next(): void
  previous(): void
  setRate(rate: PlaybackRate): void
  retryBlocked(): void
  playSavedOnly(): void
  stop(): void
  onItemEnded(listener: ItemEndedListener): () => void
}

export interface PlayerEngine extends PlayerActions {
  attach(audio: HTMLAudioElement): () => void
  setUsageListener(listener: ((usage: UsageSummary) => void) | undefined): void
}

type Resolved =
  { kind: 'url'; url: string; expiresAt: number } | { kind: 'cap'; details: CapDetails }

const URL_SAFETY_MARGIN_MS = 60_000
const SAVE_EVERY_SEC = 5
const RESTART_THRESHOLD_SEC = 3
const SILENT_UNLOCK_CLIP =
  'data:audio/mpeg;base64,//NExAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//NExAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

class DetachedError extends Error {
  constructor() {
    super('the player was detached')
    this.name = 'DetachedError'
  }
}

function keyOf(item: QueueItem): string {
  return `${item.id}:${item.lang}:${item.rev}`
}

function capDetails(error: unknown): CapDetails | null {
  if (!(error instanceof ApiError) || error.code !== 'free_tier_cap') return null
  const body = error.body as Partial<CapDetails> | undefined
  if (typeof body?.chars !== 'number' || typeof body.estimateJpy !== 'number' || !body.usage) {
    return null
  }
  return {
    code: 'free_tier_cap',
    chars: body.chars,
    estimateJpy: body.estimateJpy,
    usage: body.usage,
  }
}

export function createPlayerEngine({
  onChange,
}: {
  onChange: (snapshot: PlayerSnapshot) => void
}): PlayerEngine {
  let onUsage: (usage: UsageSummary) => void = () => undefined
  let audio: HTMLAudioElement | null = null
  let queue: QueueItem[] = []
  let index = -1
  let snapshot = INITIAL_SNAPSHOT
  let token = 0
  let epoch = 0
  let savedOnly = false
  let retriedAfterError = false
  let activeUrl: string | null = null
  let pendingSeek: number | null = null
  let prefetchedIndex = -1
  let lastSavedAt = 0
  let unbindSession: () => void = () => undefined
  const resolved = new Map<string, Resolved>()
  const listeners = new Set<ItemEndedListener>()

  function update(patch: Partial<PlayerSnapshot>) {
    snapshot = { ...snapshot, ...patch, index, queueLength: queue.length }
    onChange(snapshot)
  }

  function isFresh(entry: Resolved | undefined): entry is Resolved & { kind: 'url' } {
    return entry?.kind === 'url' && entry.expiresAt - Date.now() > URL_SAFETY_MARGIN_MS
  }

  async function resolve(item: QueueItem): Promise<Resolved> {
    const owner = epoch
    try {
      const result = await api.createAudio(
        item.id,
        item.lang,
        savedOnly ? { savedOnly: true } : undefined
      )
      if (owner !== epoch) throw new DetachedError()
      onUsage(result.usage)
      const entry: Resolved = {
        kind: 'url',
        url: result.url,
        expiresAt: Date.parse(result.expiresAt),
      }
      resolved.set(keyOf(item), entry)
      return entry
    } catch (error) {
      const details = capDetails(error)
      if (!details || owner !== epoch) throw error
      onUsage(details.usage)
      const entry: Resolved = { kind: 'cap', details }
      resolved.set(keyOf(item), entry)
      return entry
    }
  }

  function applyRate(target: HTMLAudioElement) {
    target.defaultPlaybackRate = snapshot.rate
    target.playbackRate = snapshot.rate
  }

  function releaseSession() {
    unbindSession()
    unbindSession = () => undefined
  }

  function unload(target: HTMLAudioElement) {
    target.pause()
    target.removeAttribute('src')
    target.load()
  }

  function playFrom(target: HTMLAudioElement) {
    if (!isActive(target)) return
    target.play().catch(() => {
      if (target.src === activeUrl) update({ status: 'paused' })
    })
  }

  function startItem(item: QueueItem, url: string) {
    if (!audio) return
    const target = audio
    releaseSession()
    unbindSession = bindMediaSession(target, item, {
      play: () => playFrom(target),
      pause: () => target.pause(),
      seekBy,
      seekTo,
      next,
      previous,
    })
    const saved = loadPosition(item.id, item.lang, item.rev)
    pendingSeek = saved > 0 ? saved : null
    activeUrl = url
    target.src = url
    applyRate(target)
    playFrom(target)
  }

  function finish() {
    token++
    if (audio && isActive(audio)) unload(audio)
    index = -1
    queue = []
    activeUrl = null
    releaseSession()
    update({ status: 'idle', current: null, position: 0, duration: 0, blocked: null, error: null })
  }

  function block(at: number, details: CapDetails) {
    if (savedOnly) {
      loadIndex(at + 1)
      return
    }
    const item = queue[at]
    update({
      status: 'blocked',
      current: item,
      blocked: { item, index: at, chars: details.chars, estimateJpy: details.estimateJpy },
    })
  }

  function beginItem(at: number) {
    token++
    index = at
    retriedAfterError = false
    if (audio && isActive(audio)) unload(audio)
    releaseSession()
    activeUrl = null
    update({
      status: 'loading',
      current: queue[at],
      position: 0,
      duration: 0,
      blocked: null,
      error: null,
    })
    return token
  }

  function loadIndex(at: number) {
    if (at < 0 || at >= queue.length) {
      finish()
      return
    }
    const ticket = beginItem(at)
    const item = queue[at]
    const cached = resolved.get(keyOf(item))
    if (isFresh(cached)) {
      startItem(item, cached.url)
      return
    }
    if (cached?.kind === 'cap') {
      block(at, cached.details)
      return
    }
    resolve(item)
      .then((entry) => {
        if (ticket !== token) return
        if (entry.kind === 'url') startItem(item, entry.url)
        else block(at, entry.details)
      })
      .catch((error: unknown) => {
        if (ticket !== token) return
        if (
          error instanceof ApiError &&
          (error.code === 'no_source' || error.code === 'not_saved' || error.status === 404)
        ) {
          loadIndex(at + 1)
          return
        }
        update({ status: 'error', error: "Couldn't make the audio." })
      })
  }

  function prefetch(at: number) {
    const item = queue[at]
    if (!item) return
    const cached = resolved.get(keyOf(item))
    if (isFresh(cached) || cached?.kind === 'cap') return
    resolve(item).catch(() => undefined)
  }

  function markRead(id: string) {
    let handled = false
    for (const listener of listeners) {
      if (listener(id) === true) handled = true
    }
    if (!handled) api.setReadState(id, true).catch(() => undefined)
  }

  function isActive(target: HTMLAudioElement): boolean {
    return activeUrl !== null && target.src === activeUrl
  }

  function onEnded() {
    const item = queue[index]
    if (!item) return
    clearPosition(item.id, item.lang, item.rev)
    markRead(item.id)
    const at = index + 1
    const nextItem = queue[at]
    if (!nextItem) {
      finish()
      return
    }
    const cached = resolved.get(keyOf(nextItem))
    if (isFresh(cached)) {
      beginItem(at)
      startItem(nextItem, cached.url)
      return
    }
    loadIndex(at)
  }

  function onError(target: HTMLAudioElement) {
    const item = queue[index]
    if (!item) return
    if (retriedAfterError) {
      update({ status: 'error', error: "Couldn't play this audio." })
      return
    }
    retriedAfterError = true
    const position = target.currentTime
    resolved.delete(keyOf(item))
    const ticket = token
    resolve(item)
      .then((entry) => {
        if (ticket !== token) return
        if (entry.kind === 'cap') {
          block(index, entry.details)
          return
        }
        pendingSeek = position
        activeUrl = entry.url
        target.src = entry.url
        applyRate(target)
        playFrom(target)
      })
      .catch(() => {
        if (ticket === token) update({ status: 'error', error: "Couldn't play this audio." })
      })
  }

  function seekTo(sec: number) {
    if (!audio) return
    const duration = Number.isFinite(audio.duration) ? audio.duration : Infinity
    audio.currentTime = Math.max(0, Math.min(sec, duration))
    update({ position: audio.currentTime })
  }

  function seekBy(sec: number) {
    if (!audio) return
    seekTo(audio.currentTime + sec)
  }

  function next() {
    if (index >= 0) loadIndex(index + 1)
  }

  function previous() {
    if (!audio || index < 0) return
    if (audio.currentTime > RESTART_THRESHOLD_SEC || index === 0) seekTo(0)
    else loadIndex(index - 1)
  }

  function unlock() {
    if (!audio || !audio.paused) return
    activeUrl = null
    audio.src = SILENT_UNLOCK_CLIP
    audio.play().catch(() => undefined)
  }

  return {
    attach(target) {
      audio = target
      const handlers: [string, () => void][] = [
        [
          'playing',
          () => {
            if (!isActive(target)) return
            update({ status: 'playing' })
            if (prefetchedIndex !== index) {
              prefetchedIndex = index
              prefetch(index + 1)
            }
          },
        ],
        [
          'pause',
          () => {
            if (!isActive(target) || target.ended) return
            const item = queue[index]
            if (item) savePosition(item.id, item.lang, item.rev, target.currentTime)
            update({ status: 'paused' })
          },
        ],
        [
          'timeupdate',
          () => {
            if (!isActive(target)) return
            const item = queue[index]
            if (item && Math.abs(target.currentTime - lastSavedAt) >= SAVE_EVERY_SEC) {
              lastSavedAt = target.currentTime
              savePosition(item.id, item.lang, item.rev, target.currentTime)
            }
            update({ position: target.currentTime })
          },
        ],
        [
          'loadedmetadata',
          () => {
            if (!isActive(target)) return
            if (pendingSeek !== null) {
              target.currentTime = pendingSeek
              pendingSeek = null
            }
            update({ duration: target.duration, position: target.currentTime })
          },
        ],
        [
          'durationchange',
          () => {
            if (isActive(target)) update({ duration: target.duration })
          },
        ],
        [
          'ended',
          () => {
            if (isActive(target)) onEnded()
          },
        ],
        [
          'error',
          () => {
            if (isActive(target)) onError(target)
          },
        ],
      ]
      for (const [type, handler] of handlers) target.addEventListener(type, handler)
      return () => {
        for (const [type, handler] of handlers) target.removeEventListener(type, handler)
        if (audio !== target) return
        epoch++
        unload(target)
        savedOnly = false
        pendingSeek = null
        prefetchedIndex = -1
        lastSavedAt = 0
        finish()
        audio = null
      }
    },

    playQueue(items, start) {
      queue = items
      savedOnly = false
      prefetchedIndex = -1
      for (const [key, entry] of resolved) if (entry.kind === 'cap') resolved.delete(key)
      unlock()
      loadIndex(start)
    },

    toggle() {
      if (!audio) return
      if (snapshot.status === 'error') {
        loadIndex(index)
        return
      }
      if (!isActive(audio)) return
      if (audio.paused) playFrom(audio)
      else audio.pause()
    },

    seekBy,
    seekTo,
    next,
    previous,

    setRate(rate) {
      update({ rate })
      if (audio) applyRate(audio)
    },

    retryBlocked() {
      const blocked = snapshot.blocked
      if (!blocked) return
      resolved.delete(keyOf(blocked.item))
      unlock()
      loadIndex(blocked.index)
    },

    playSavedOnly() {
      const blocked = snapshot.blocked
      if (!blocked) return
      savedOnly = true
      unlock()
      loadIndex(blocked.index + 1)
    },

    setUsageListener(listener) {
      onUsage = listener ?? (() => undefined)
    },

    stop() {
      finish()
    },

    onItemEnded(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
