import type { Bookmark } from '../api'
import { textLanguage } from '../textLanguage'
import type { QueueItem } from './types'

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

export function toQueueItem(bookmark: Bookmark & { summary: string }): QueueItem {
  return {
    id: bookmark.id,
    title: bookmark.title,
    host: hostOf(bookmark.url),
    lang: textLanguage(bookmark.summary),
  }
}

export function buildUnreadQueue(
  bookmarks: Bookmark[],
  startId?: string
): { items: QueueItem[]; start: number } {
  const items = bookmarks
    .filter((b): b is Bookmark & { summary: string } => Boolean(b.summary))
    .filter((b) => !b.isRead || b.id === startId)
    .map(toQueueItem)
  const start = startId
    ? Math.max(
        0,
        items.findIndex((item) => item.id === startId)
      )
    : 0
  return { items, start }
}
