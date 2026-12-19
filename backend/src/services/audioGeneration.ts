import * as firestore from './firestore'
import type { AudioMeta, BookmarkDoc } from './firestore'
import { audioPath } from './audioStore'
import type { AudioStore } from './audioStore'
import { chunkForTts, toSpeechText } from './speechText'
import { sourceHash, speechSource } from './speechSource'
import { SynthesisError, TTS_CHUNK_BYTES, VOICES } from './tts'
import type { SpeechLang, Synthesizer } from './tts'
import { billableChars } from './ttsUsageRules'
import type { UsageOutcome, UsageStore } from './ttsUsageStore'

export const AUDIO_MAX_AGE_MS = 29 * 24 * 3600 * 1000

export class NoSpeechSourceError extends Error {
  constructor() {
    super('this bookmark has no summary text in that language')
    this.name = 'NoSpeechSourceError'
  }
}

export class BookmarkGoneError extends Error {
  constructor() {
    super('the bookmark was deleted while its audio was generated')
    this.name = 'BookmarkGoneError'
  }
}

export class SourceChangedError extends Error {
  constructor() {
    super('the summary changed while its audio was generated')
    this.name = 'SourceChangedError'
  }
}

export interface AudioGenerator {
  getOrCreate(bookmark: BookmarkDoc, lang: SpeechLang): Promise<AudioMeta>
  getSaved(bookmark: BookmarkDoc, lang: SpeechLang): Promise<AudioMeta | null>
}

interface AudioDb {
  storeAudioMeta(id: string, lang: SpeechLang, meta: AudioMeta): Promise<boolean>
  getBookmark(id: string): Promise<BookmarkDoc | null>
}

function failureOutcome(error: unknown, chars: number): UsageOutcome {
  if (error instanceof SynthesisError) return { ...error.sent, errorCode: error.code }
  return { okChars: 0, uncertainChars: chars, rejectedChars: 0, errorCode: 'UNKNOWN' }
}

export function createAudioGenerator({
  synthesizer,
  store,
  usage,
  db = firestore,
  now = () => new Date(),
}: {
  synthesizer: Synthesizer
  store: AudioStore
  usage: UsageStore
  db?: AudioDb
  now?: () => Date
}): AudioGenerator {
  const inFlight = new Map<string, Promise<AudioMeta>>()

  function recordCacheHit(): void {
    usage.recordCacheHit().catch((error: unknown) => {
      console.error('recording a read-aloud cache hit failed:', error)
    })
  }

  function isFresh(meta: AudioMeta | undefined, hash: string): meta is AudioMeta {
    if (!meta || meta.sourceHash !== hash) return false
    return now().getTime() - Date.parse(meta.createdAt) < AUDIO_MAX_AGE_MS
  }

  async function synthesizeCounted(
    bookmark: BookmarkDoc,
    lang: SpeechLang,
    text: string
  ): Promise<{ mp3: Buffer; durationSec: number }> {
    const chars = billableChars(text)
    const { entryId } = await usage.reserve({
      bookmarkId: bookmark.id,
      lang,
      voice: VOICES[lang].name,
      chars,
      requests: chunkForTts(text, TTS_CHUNK_BYTES).length,
    })
    let outcome: UsageOutcome = failureOutcome(null, chars)
    try {
      const result = await synthesizer.synthesize(text, lang)
      outcome = { okChars: result.chars, uncertainChars: 0, rejectedChars: 0 }
      return result
    } catch (error) {
      outcome = failureOutcome(error, chars)
      throw error
    } finally {
      await usage.settle(entryId, outcome).catch((error: unknown) => {
        console.error(`settling read-aloud usage entry ${entryId} failed:`, error)
      })
    }
  }

  async function generate(
    bookmark: BookmarkDoc,
    lang: SpeechLang,
    source: string,
    hash: string
  ): Promise<AudioMeta> {
    const { mp3, durationSec } = await synthesizeCounted(bookmark, lang, toSpeechText(source))
    const path = audioPath(bookmark.id, lang, hash)
    await store.save(path, mp3)
    const meta: AudioMeta = { path, sourceHash: hash, durationSec, createdAt: now().toISOString() }
    if (await db.storeAudioMeta(bookmark.id, lang, meta)) return meta
    await store.remove(path).catch((error: unknown) => {
      console.error(`removing stale audio ${path} failed:`, error)
    })
    const current = await db.getBookmark(bookmark.id)
    throw current ? new SourceChangedError() : new BookmarkGoneError()
  }

  return {
    async getSaved(bookmark, lang) {
      const source = speechSource(bookmark, lang)
      if (source === null) throw new NoSpeechSourceError()
      const stored = bookmark.audio?.[lang]
      if (!isFresh(stored, sourceHash(source))) return null
      recordCacheHit()
      return stored
    },

    async getOrCreate(bookmark, lang) {
      const source = speechSource(bookmark, lang)
      if (source === null) throw new NoSpeechSourceError()
      const hash = sourceHash(source)
      const stored = bookmark.audio?.[lang]
      if (isFresh(stored, hash)) {
        recordCacheHit()
        return stored
      }
      const key = `${bookmark.id}:${lang}:${hash}`
      const running = inFlight.get(key)
      if (running) {
        recordCacheHit()
        return running
      }
      const generation = generate(bookmark, lang, source, hash).finally(() => {
        inFlight.delete(key)
      })
      inFlight.set(key, generation)
      return generation
    },
  }
}
