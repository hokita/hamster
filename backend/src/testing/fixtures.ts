import type { BookmarkDoc } from '../services/firestore'

export function bookmarkDoc(overrides: Partial<BookmarkDoc> = {}): BookmarkDoc {
  return {
    id: 'abc',
    url: 'https://example.com/',
    title: 'Example',
    isRead: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}
