import { Router } from 'express'
import type { Request, Response } from 'express'
import * as db from '../services/firestore'
import type { BookmarkDoc } from '../services/firestore'
import { withoutAudio, withoutTranslation } from '../services/withoutTranslation'
import { fetchArticleText } from '../services/articleFetcher'
import { parseYouTubeVideoId, isYouTubeSummariesEnabled } from '../services/youtube'
import { saveBookmark } from '../services/bookmarkSave'
import {
  createSummaryGenerator,
  describeSummaryFailure,
  RUNNING_ELSEWHERE,
} from '../services/summaryGeneration'
import type { SummaryGenerator } from '../services/summaryGeneration'
import { answerQuestion, isChatConfigured, ChatUnavailableError } from '../services/articleChat'
import type { ChatMessage } from '../services/articleChat'
import {
  BookmarkGoneError,
  NoSpeechSourceError,
  SourceChangedError,
} from '../services/audioGeneration'
import type { AudioGenerator } from '../services/audioGeneration'
import type { AudioStore } from '../services/audioStore'
import { SynthesisError } from '../services/tts'
import type { SpeechLang } from '../services/tts'
import { CapReachedError } from '../services/ttsUsageStore'
import type { UsageStore } from '../services/ttsUsageStore'

export interface AudioFeature {
  generator: AudioGenerator
  store: AudioStore
  usage: UsageStore
}

export const AUDIO_URL_TTL_SEC = 3600
const CHIRP3_HD_USD_PER_MILLION_CHARS = 30
const JPY_PER_USD = 162

function estimateJpy(chars: number): number {
  return Math.round(((chars * CHIRP3_HD_USD_PER_MILLION_CHARS) / 1e6) * JPY_PER_USD)
}

function isSpeechLang(value: unknown): value is SpeechLang {
  return value === 'en' || value === 'ja'
}

function withVideoId(bookmark: BookmarkDoc): BookmarkDoc & { videoId?: string } {
  const videoId = parseYouTubeVideoId(bookmark.url)
  return videoId ? { ...bookmark, videoId } : bookmark
}

export function createBookmarksRouter({
  summaries = createSummaryGenerator(),
  audio = null,
  now = () => new Date(),
}: { summaries?: SummaryGenerator; audio?: AudioFeature | null; now?: () => Date } = {}): Router {
  const router = Router()

  router.get('/', async (_req: Request, res: Response) => {
    try {
      const bookmarks = await db.listBookmarks()
      res.json(bookmarks.map((bookmark) => withVideoId(withoutTranslation(bookmark))))
    } catch {
      res.status(500).json({ error: 'Failed to list bookmarks' })
    }
  })

  router.post('/', async (req: Request, res: Response) => {
    const { url } = req.body as { url?: unknown }
    if (typeof url !== 'string' || !url) {
      res.status(400).json({ error: 'url is required' })
      return
    }
    if (!/^https?:\/\//.test(url)) {
      res.status(400).json({ error: 'url must be an http(s) URL' })
      return
    }
    try {
      const bookmark = await saveBookmark(url)
      res.status(201).json(withVideoId(bookmark))
    } catch {
      res.status(500).json({ error: 'Failed to create bookmark' })
    }
  })

  router.get('/:id', async (req: Request, res: Response) => {
    try {
      const bookmark = await db.getBookmark(req.params.id)
      if (!bookmark) {
        res.status(404).json({ error: 'Bookmark not found' })
        return
      }
      res.json(withVideoId(withoutAudio(bookmark)))
    } catch {
      res.status(500).json({ error: 'Failed to load bookmark' })
    }
  })

  router.delete('/:id', async (req: Request, res: Response) => {
    try {
      await db.deleteBookmark(req.params.id)
    } catch {
      res.status(500).json({ error: 'Failed to delete bookmark' })
      return
    }
    if (audio) {
      await audio.store.removeAll(req.params.id).catch((error: unknown) => {
        console.error(`removing audio for deleted bookmark ${req.params.id} failed:`, error)
      })
    }
    res.status(204).end()
  })

  router.post('/:id/audio', async (req: Request, res: Response) => {
    if (!audio) {
      res.status(503).json({ error: 'Read-aloud is not configured', code: 'audio_disabled' })
      return
    }
    const { lang, savedOnly } = (req.body ?? {}) as { lang?: unknown; savedOnly?: unknown }
    if (!isSpeechLang(lang)) {
      res.status(400).json({ error: "lang must be 'en' or 'ja'" })
      return
    }
    if (savedOnly !== undefined && typeof savedOnly !== 'boolean') {
      res.status(400).json({ error: 'savedOnly must be a boolean' })
      return
    }
    let bookmark
    try {
      bookmark = await db.getBookmark(req.params.id)
    } catch {
      res.status(500).json({ error: 'Failed to load bookmark' })
      return
    }
    if (!bookmark) {
      res.status(404).json({ error: 'Bookmark not found' })
      return
    }

    try {
      const meta = savedOnly
        ? await audio.generator.getSaved(bookmark, lang)
        : await audio.generator.getOrCreate(bookmark, lang)
      if (meta === null) {
        res.status(409).json({ error: 'This summary has no saved audio', code: 'not_saved' })
        return
      }
      const url = await audio.store.signedUrl(meta.path, AUDIO_URL_TTL_SEC)
      const usage = await audio.usage.getUsage()
      res.json({
        url,
        durationSec: meta.durationSec,
        expiresAt: new Date(now().getTime() + AUDIO_URL_TTL_SEC * 1000).toISOString(),
        usage,
      })
    } catch (error) {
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
        console.error(`read-aloud audio failed for bookmark ${bookmark.id}:`, error)
        const code = error instanceof SynthesisError ? 'synthesis_failed' : 'audio_failed'
        res.status(502).json({ error: 'Failed to make the audio', code })
      }
    }
  })

  router.put('/:id/read', async (req: Request, res: Response) => {
    const { isRead } = req.body as { isRead?: unknown }
    if (typeof isRead !== 'boolean') {
      res.status(400).json({ error: 'isRead must be a boolean' })
      return
    }
    try {
      const updated = await db.setReadState(req.params.id, isRead)
      if (!updated) {
        res.status(404).json({ error: 'Bookmark not found' })
        return
      }
      res.status(204).end()
    } catch {
      res.status(500).json({ error: 'Failed to update the read state' })
    }
  })

  router.post('/:id/summary', async (req: Request, res: Response) => {
    let bookmark
    try {
      bookmark = await db.getBookmark(req.params.id)
    } catch {
      res.status(500).json({ error: 'Failed to load bookmark' })
      return
    }
    if (!bookmark) {
      res.status(404).json({ error: 'Bookmark not found' })
      return
    }

    let generation = summaries.join(bookmark.id)
    if (!generation) {
      if (summaries.isRunningElsewhere(bookmark)) {
        res.status(RUNNING_ELSEWHERE.httpStatus).json(RUNNING_ELSEWHERE.body)
        return
      }
      generation = summaries.start(bookmark)
    }

    try {
      const { summary, shortSummary, labels } = await generation
      res.json({
        summary,
        ...(shortSummary ? { shortSummary } : {}),
        ...(labels ? { labels } : {}),
      })
    } catch (error) {
      console.error(`summary generation failed for bookmark ${bookmark.id}:`, error)
      const { httpStatus, body } = describeSummaryFailure(error)
      res.status(httpStatus).json(body)
    }
  })

  router.post('/:id/chat', async (req: Request, res: Response) => {
    const messages = parseChatMessages(req.body)
    if (!messages) {
      res.status(400).json({ error: 'messages must be a non-empty list of chat turns' })
      return
    }

    let bookmark
    try {
      bookmark = await db.getBookmark(req.params.id)
    } catch {
      res.status(500).json({ error: 'Failed to load bookmark' })
      return
    }
    if (!bookmark) {
      res.status(404).json({ error: 'Bookmark not found' })
      return
    }

    if (!isChatConfigured()) {
      res.status(503).json({ error: 'Chat is not configured' })
      return
    }

    const isVideo = isYouTubeSummariesEnabled() && parseYouTubeVideoId(bookmark.url) !== null
    let text: string | null
    try {
      text = isVideo ? await db.getTranscript(bookmark.id) : await fetchArticleText(bookmark.url)
    } catch {
      text = null
    }
    try {
      const answer = isVideo
        ? await answerQuestion(bookmark.title, text, messages, 'video')
        : await answerQuestion(bookmark.title, text, messages)
      res.json({ answer })
    } catch (error) {
      console.error(`chat answer failed for bookmark ${bookmark.id}:`, error)
      if (error instanceof ChatUnavailableError) {
        res.status(503).json({ error: 'Chat is not configured' })
      } else {
        res.status(502).json({ error: 'Failed to answer the question' })
      }
    }
  })

  return router
}

const MAX_CHAT_MESSAGES = 40
const MAX_CHAT_USER_MESSAGE_CHARS = 4000
const MAX_CHAT_MODEL_MESSAGE_CHARS = 40_000

function parseChatMessages(body: unknown): ChatMessage[] | null {
  if (typeof body !== 'object' || body === null) return null
  const { messages } = body as { messages?: unknown }
  if (!Array.isArray(messages) || messages.length === 0) return null
  if (messages.length > MAX_CHAT_MESSAGES) return null
  for (const [index, message] of messages.entries()) {
    if (typeof message !== 'object' || message === null) return null
    const { role, text } = message as { role?: unknown; text?: unknown }
    if (role !== (index % 2 === 0 ? 'user' : 'model')) return null
    if (typeof text !== 'string' || !text.trim()) return null
    const maxChars = role === 'model' ? MAX_CHAT_MODEL_MESSAGE_CHARS : MAX_CHAT_USER_MESSAGE_CHARS
    if (text.length > maxChars) return null
  }
  const last = messages[messages.length - 1] as ChatMessage
  if (last.role !== 'user') return null
  return messages as ChatMessage[]
}
