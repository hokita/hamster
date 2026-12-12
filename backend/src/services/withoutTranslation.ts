import type { BookmarkDoc } from './firestore'

export function withoutTranslation(bookmark: BookmarkDoc): BookmarkDoc {
  const rest = { ...bookmark }
  delete rest.summaryTranslation
  return rest
}
