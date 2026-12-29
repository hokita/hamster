import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUDIO_MAX_AGE_MS,
  BookmarkGoneError,
  createAudioGenerator,
  NoSpeechSourceError,
  SourceChangedError,
} from './audioGeneration'
import type { AudioStore } from './audioStore'
import type { AudioMeta, BookmarkDoc } from './firestore'
import { chunkForTts, toSpeechText } from './speechText'
import { sourceHash } from './speechSource'
import { SynthesisError, TTS_CHUNK_BYTES } from './tts'
import type { Synthesizer } from './tts'
import { billableChars } from './ttsUsageRules'
import { CapReachedError, toUsageSummary } from './ttsUsageStore'
import type { UsageStore } from './ttsUsageStore'

const NOW = new Date('2026-12-19T00:00:00.000Z')
const SUMMARY = '## Key points\n\n- **One** — the first point.\n- **Two** — the second point.'
const SPEECH = toSpeechText(SUMMARY)

function bookmark(fields: Partial<BookmarkDoc> = {}): BookmarkDoc {
  return {
    id: 'b1',
    url: 'https://example.com',
    title: 'T',
    summary: SUMMARY,
    isRead: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...fields,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const events: string[] = []
let synthesize: ReturnType<typeof vi.fn<Synthesizer['synthesize']>>
let store: { [K in keyof AudioStore]: ReturnType<typeof vi.fn<AudioStore[K]>> }
let usage: { [K in keyof UsageStore]: ReturnType<typeof vi.fn<UsageStore[K]>> }
let storeAudioMeta: ReturnType<
  typeof vi.fn<(id: string, lang: 'en' | 'ja', meta: AudioMeta) => Promise<boolean>>
>
let getBookmark: ReturnType<typeof vi.fn<(id: string) => Promise<BookmarkDoc | null>>>

function generator() {
  return createAudioGenerator({
    synthesizer: { synthesize },
    store,
    usage,
    db: { storeAudioMeta, getBookmark },
    now: () => NOW,
  })
}

const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

beforeEach(() => {
  events.length = 0
  consoleError.mockClear()
  synthesize = vi.fn(async (text: string) => {
    events.push('synthesize')
    return { mp3: Buffer.from('mp3'), durationSec: 12.5, chars: billableChars(text) }
  })
  store = {
    save: vi.fn(async () => undefined),
    signedUrl: vi.fn(async () => 'https://signed'),
    remove: vi.fn(async () => undefined),
    removeAll: vi.fn(async () => undefined),
  }
  usage = {
    reserve: vi.fn(async () => {
      events.push('reserve')
      return { entryId: 'e1', month: '2026-12' }
    }),
    settle: vi.fn(async () => {
      events.push('settle')
    }),
    recordCacheHit: vi.fn(async () => undefined),
    getUsage: vi.fn(),
    updateSettings: vi.fn(),
  }
  storeAudioMeta = vi.fn(async () => true)
  getBookmark = vi.fn(async () => bookmark())
})

describe('createAudioGenerator', () => {
  it('synthesizes, stores the mp3 and the pointer, and returns the pointer', async () => {
    const meta = await generator().getOrCreate(bookmark(), 'en')

    const hash = sourceHash(SUMMARY)
    expect(synthesize).toHaveBeenCalledWith(SPEECH, 'en')
    expect(store.save).toHaveBeenCalledWith(`audio/b1/en-${hash}.mp3`, Buffer.from('mp3'))
    expect(meta).toEqual({
      path: `audio/b1/en-${hash}.mp3`,
      sourceHash: hash,
      durationSec: 12.5,
      createdAt: NOW.toISOString(),
    })
    expect(storeAudioMeta).toHaveBeenCalledWith('b1', 'en', meta)
  })

  it('throws NoSpeechSourceError when the language has no text', async () => {
    await expect(generator().getOrCreate(bookmark(), 'ja')).rejects.toBeInstanceOf(
      NoSpeechSourceError
    )
    expect(usage.reserve).not.toHaveBeenCalled()
  })

  it('reuses stored audio when the hash matches', async () => {
    const stored: AudioMeta = {
      path: 'audio/b1/en-x.mp3',
      sourceHash: sourceHash(SUMMARY),
      durationSec: 9,
      createdAt: '2026-12-18T00:00:00.000Z',
    }

    const meta = await generator().getOrCreate(bookmark({ audio: { en: stored } }), 'en')

    expect(meta).toBe(stored)
    expect(synthesize).not.toHaveBeenCalled()
    expect(usage.reserve).not.toHaveBeenCalled()
    expect(usage.recordCacheHit).toHaveBeenCalledTimes(1)
  })

  it('regenerates when the summary changed', async () => {
    const stored: AudioMeta = {
      path: 'audio/b1/en-old.mp3',
      sourceHash: 'old',
      durationSec: 9,
      createdAt: '2026-12-18T00:00:00.000Z',
    }

    await generator().getOrCreate(bookmark({ audio: { en: stored } }), 'en')

    expect(synthesize).toHaveBeenCalledTimes(1)
    expect(usage.recordCacheHit).not.toHaveBeenCalled()
  })

  it('regenerates audio the bucket has already expired', async () => {
    const stored: AudioMeta = {
      path: 'audio/b1/en-x.mp3',
      sourceHash: sourceHash(SUMMARY),
      durationSec: 9,
      createdAt: new Date(NOW.getTime() - AUDIO_MAX_AGE_MS).toISOString(),
    }

    await generator().getOrCreate(bookmark({ audio: { en: stored } }), 'en')

    expect(synthesize).toHaveBeenCalledTimes(1)
  })

  it('keeps audio pointers for 29 days', () => {
    expect(AUDIO_MAX_AGE_MS).toBe(29 * 24 * 3600 * 1000)
  })

  it('joins an in-flight generation and reserves once', async () => {
    const gate = deferred<void>()
    synthesize.mockImplementation(async (text: string) => {
      await gate.promise
      return { mp3: Buffer.from('mp3'), durationSec: 1, chars: billableChars(text) }
    })
    const g = generator()

    const first = g.getOrCreate(bookmark(), 'en')
    const second = g.getOrCreate(bookmark(), 'en')
    gate.resolve()

    expect(await second).toEqual(await first)
    expect(synthesize).toHaveBeenCalledTimes(1)
    expect(usage.reserve).toHaveBeenCalledTimes(1)
    expect(usage.recordCacheHit).toHaveBeenCalledTimes(1)
  })

  it('reserves the billable chars of all chunks before the first call', async () => {
    await generator().getOrCreate(bookmark(), 'en')

    expect(usage.reserve).toHaveBeenCalledWith({
      bookmarkId: 'b1',
      lang: 'en',
      voice: 'en-US-Chirp3-HD-Kore',
      chars: billableChars(SPEECH),
      requests: chunkForTts(SPEECH, TTS_CHUNK_BYTES).length,
    })
    expect(events).toEqual(['reserve', 'synthesize', 'settle'])
  })

  it('settles ok with the sum of the chunk chars', async () => {
    await generator().getOrCreate(bookmark(), 'en')

    expect(usage.settle).toHaveBeenCalledWith('e1', {
      okChars: billableChars(SPEECH),
      uncertainChars: 0,
      rejectedChars: 0,
    })
  })

  it('counts only the chunks that were sent when a synthesis fails', async () => {
    synthesize.mockRejectedValue(
      new SynthesisError('failed', 'UNAVAILABLE', {
        okChars: 10,
        uncertainChars: 5,
        rejectedChars: 0,
      })
    )

    await expect(generator().getOrCreate(bookmark(), 'en')).rejects.toBeInstanceOf(SynthesisError)

    expect(usage.settle).toHaveBeenCalledWith('e1', {
      okChars: 10,
      uncertainChars: 5,
      rejectedChars: 0,
      errorCode: 'UNAVAILABLE',
    })
    expect(store.save).not.toHaveBeenCalled()
  })

  it('counts every reserved char as uncertain after an unexpected error', async () => {
    synthesize.mockRejectedValue(new Error('crash'))

    await expect(generator().getOrCreate(bookmark(), 'en')).rejects.toThrow('crash')

    expect(usage.settle).toHaveBeenCalledWith('e1', {
      okChars: 0,
      uncertainChars: billableChars(SPEECH),
      rejectedChars: 0,
      errorCode: 'UNKNOWN',
    })
  })

  it('does not call the synthesizer when the cap is reached', async () => {
    const usageAtCap = toUsageSummary({
      month: '2026-12',
      limit: 100,
      monthly: undefined,
      settings: undefined,
    })
    usage.reserve.mockRejectedValue(new CapReachedError(usageAtCap, 100))

    await expect(generator().getOrCreate(bookmark(), 'en')).rejects.toBeInstanceOf(CapReachedError)

    expect(synthesize).not.toHaveBeenCalled()
    expect(usage.settle).not.toHaveBeenCalled()
  })

  it('still returns the audio when settling fails', async () => {
    usage.settle.mockRejectedValue(new Error('firestore down'))

    await expect(generator().getOrCreate(bookmark(), 'en')).resolves.toMatchObject({
      durationSec: 12.5,
    })
    expect(consoleError).toHaveBeenCalled()
  })

  it('drops audio when the bookmark vanished', async () => {
    storeAudioMeta.mockResolvedValue(false)
    getBookmark.mockResolvedValue(null)

    await expect(generator().getOrCreate(bookmark(), 'en')).rejects.toBeInstanceOf(
      BookmarkGoneError
    )

    expect(store.remove).toHaveBeenCalledWith(`audio/b1/en-${sourceHash(SUMMARY)}.mp3`)
  })

  it('drops audio when the summary changed during synthesis', async () => {
    storeAudioMeta.mockResolvedValue(false)
    getBookmark.mockResolvedValue(bookmark({ summary: 'A newer summary.' }))

    await expect(generator().getOrCreate(bookmark(), 'en')).rejects.toBeInstanceOf(
      SourceChangedError
    )

    expect(store.remove).toHaveBeenCalledTimes(1)
  })

  it('starts a fresh generation after a failed one', async () => {
    synthesize.mockRejectedValueOnce(new Error('crash'))
    const g = generator()

    await expect(g.getOrCreate(bookmark(), 'en')).rejects.toThrow('crash')
    await expect(g.getOrCreate(bookmark(), 'en')).resolves.toMatchObject({ durationSec: 12.5 })

    expect(usage.reserve).toHaveBeenCalledTimes(2)
  })

  describe('getSaved', () => {
    const stored: AudioMeta = {
      path: 'audio/b1/en-x.mp3',
      sourceHash: sourceHash(SUMMARY),
      durationSec: 9,
      createdAt: '2026-12-18T00:00:00.000Z',
    }

    it('returns stored audio and records a cache hit', async () => {
      const meta = await generator().getSaved(bookmark({ audio: { en: stored } }), 'en')

      expect(meta).toBe(stored)
      expect(usage.recordCacheHit).toHaveBeenCalledTimes(1)
    })

    it('makes no reservation and no synthesize call when nothing is saved', async () => {
      await expect(generator().getSaved(bookmark(), 'en')).resolves.toBeNull()

      expect(usage.reserve).not.toHaveBeenCalled()
      expect(synthesize).not.toHaveBeenCalled()
      expect(store.save).not.toHaveBeenCalled()
    })

    it('treats audio of an older summary or an expired object as not saved', async () => {
      const g = generator()
      await expect(
        g.getSaved(bookmark({ audio: { en: { ...stored, sourceHash: 'old' } } }), 'en')
      ).resolves.toBeNull()
      const expired = new Date(NOW.getTime() - AUDIO_MAX_AGE_MS).toISOString()
      await expect(
        g.getSaved(bookmark({ audio: { en: { ...stored, createdAt: expired } } }), 'en')
      ).resolves.toBeNull()
      expect(synthesize).not.toHaveBeenCalled()
    })

    it('throws NoSpeechSourceError when the language has no text', async () => {
      await expect(generator().getSaved(bookmark(), 'ja')).rejects.toBeInstanceOf(
        NoSpeechSourceError
      )
    })
  })
})
