import type { BookmarkDoc } from '../../services/firestore'
import { parseYouTubeVideoId } from '../../services/youtube'

export function withVideoId(bookmark: BookmarkDoc): BookmarkDoc & { videoId?: string } {
  const videoId = parseYouTubeVideoId(bookmark.url)
  return videoId ? { ...bookmark, videoId } : bookmark
}
