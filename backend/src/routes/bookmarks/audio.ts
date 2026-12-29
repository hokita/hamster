import type { Request, Response } from 'express'
import {
  BookmarkGoneError,
  NoSpeechSourceError,
  SourceChangedError,
} from '../../services/audioGeneration'
import type { AudioGenerator } from '../../services/audioGeneration'
import type { AudioStore } from '../../services/audioStore'
import { SynthesisError } from '../../services/tts'
import { CapReachedError } from '../../services/ttsUsageStore'
import type { UsageStore } from '../../services/ttsUsageStore'
import { parseAudioBody } from '../bookmarkBodies'
import { loadBookmark } from './loadBookmark'

export interface AudioFeature {
  generator: AudioGenerator
  store: AudioStore
  usage: UsageStore
}

const AUDIO_URL_TTL_SEC = 3600
const CHIRP3_HD_USD_PER_MILLION_CHARS = 30
const JPY_PER_USD = 162

function estimateJpy(chars: number): number {
  return Math.round(((chars * CHIRP3_HD_USD_PER_MILLION_CHARS) / 1e6) * JPY_PER_USD)
}

function sendAudioFailure(res: Response, error: unknown, bookmarkId: string) {
  if (error instanceof NoSpeechSourceError) {
    res.status(409).json({ error: error.message, code: 'no_source' })
  } else if (error instanceof CapReachedError) {
    res.status(409).json({
      error: error.message,
      code: 'free_tier_cap',
      chars: error.chars,
      estimateJpy: estimateJpy(error.chars),
      usage: error.usage,
    })
  } else if (error instanceof BookmarkGoneError) {
    res.status(404).json({ error: 'Bookmark not found' })
  } else if (error instanceof SourceChangedError) {
    res.status(409).json({ error: error.message, code: 'source_changed' })
  } else {
    console.error(`read-aloud audio failed for bookmark ${bookmarkId}:`, error)
    const code = error instanceof SynthesisError ? 'synthesis_failed' : 'audio_failed'
    res.status(502).json({ error: 'Failed to make the audio', code })
  }
}

export function makeAudio(audio: AudioFeature | null, now: () => Date) {
  return async (req: Request, res: Response) => {
    if (!audio) {
      res.status(503).json({ error: 'Read-aloud is not configured', code: 'audio_disabled' })
      return
    }
    const audioBody = parseAudioBody(req.body)
    if (!audioBody.ok) {
      res.status(400).json({ error: audioBody.error })
      return
    }
    const bookmark = await loadBookmark(req.params.id, res)
    if (!bookmark) return

    try {
      const meta = audioBody.savedOnly
        ? await audio.generator.getSaved(bookmark, audioBody.lang)
        : await audio.generator.getOrCreate(bookmark, audioBody.lang)
      if (meta === null) {
        res.status(409).json({ error: 'This summary has no saved audio', code: 'not_saved' })
        return
      }
      const url = await audio.store.signedUrl(meta.path, AUDIO_URL_TTL_SEC)
      const usage = await audio.usage.getUsage()
      const expiresAt = new Date(now().getTime() + AUDIO_URL_TTL_SEC * 1000).toISOString()
      res.json({ url, durationSec: meta.durationSec, expiresAt, usage })
    } catch (error) {
      sendAudioFailure(res, error, bookmark.id)
    }
  }
}
