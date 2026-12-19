import type { Bookmark, SpeechLang } from '../api'
import { textLanguage } from '../textLanguage'
import type { QueueItem } from './types'

const FNV_OFFSET = 0x811c9dc5
const FNV_PRIME = 0x01000193

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

export function sourceRevision(text: string): string {
  let hash = FNV_OFFSET
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), FNV_PRIME)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function spokenText(bookmark: Bookmark & { summary: string }, lang: SpeechLang): string {
  if (lang === 'ja' && textLanguage(bookmark.summary) !== 'ja' && bookmark.summaryTranslation) {
    return bookmark.summaryTranslation
  }
  return bookmark.summary
}

export function toQueueItem(
  bookmark: Bookmark & { summary: string },
  lang: SpeechLang = textLanguage(bookmark.summary)
): QueueItem {
  return {
    id: bookmark.id,
    title: bookmark.title,
    host: hostOf(bookmark.url),
    lang,
    rev: sourceRevision(spokenText(bookmark, lang)),
  }
}

export function buildUnreadQueue(
  bookmarks: Bookmark[],
  startId?: string
): { items: QueueItem[]; start: number } {
  const items = bookmarks
    .filter((b): b is Bookmark & { summary: string } => Boolean(b.summary))
    .filter((b) => !b.isRead || b.id === startId)
    .map((b) => toQueueItem(b))
  const start = startId
    ? Math.max(
        0,
        items.findIndex((item) => item.id === startId)
      )
    : 0
  return { items, start }
}
