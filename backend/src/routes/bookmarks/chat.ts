import type { Request, Response } from 'express'
import * as db from '../../services/firestore'
import type { BookmarkDoc } from '../../services/firestore'
import { fetchArticleText } from '../../services/articleFetcher'
import { parseYouTubeVideoId, isYouTubeSummariesEnabled } from '../../services/youtube'
import { answerQuestion, isChatConfigured, ChatUnavailableError } from '../../services/articleChat'
import { parseChatMessages } from '../bookmarkBodies'
import { loadBookmark } from './loadBookmark'

async function sourceText(bookmark: BookmarkDoc, isVideo: boolean): Promise<string | null> {
  try {
    return isVideo ? await db.getTranscript(bookmark.id) : await fetchArticleText(bookmark.url)
  } catch {
    return null
  }
}

export async function chatAboutBookmark(req: Request, res: Response) {
  const messages = parseChatMessages(req.body)
  if (!messages) {
    res.status(400).json({ error: 'messages must be a non-empty list of chat turns' })
    return
  }
  const bookmark = await loadBookmark(req.params.id, res)
  if (!bookmark) return
  if (!isChatConfigured()) {
    res.status(503).json({ error: 'Chat is not configured' })
    return
  }

  const isVideo = isYouTubeSummariesEnabled() && parseYouTubeVideoId(bookmark.url) !== null
  const text = await sourceText(bookmark, isVideo)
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
}
