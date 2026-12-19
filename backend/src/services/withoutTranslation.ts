import type { BookmarkDoc } from './firestore'

export function withoutAudio(bookmark: BookmarkDoc): BookmarkDoc {
  const rest = { ...bookmark }
  delete rest.audio
  return rest
}

export function withoutTranslation(bookmark: BookmarkDoc): BookmarkDoc {
  const rest = withoutAudio(bookmark)
  delete rest.summaryTranslation
  return rest
}
