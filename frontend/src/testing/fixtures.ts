import type { Bookmark } from '../api'

export function makeBookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: 'abc',
    url: 'https://example.com/',
    title: 'Example',
    isRead: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}
