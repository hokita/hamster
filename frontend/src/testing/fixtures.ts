import type { Bookmark, UsageSummary } from '../api'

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

export function makeUsageSummary(overrides: Partial<UsageSummary> = {}): UsageSummary {
  return {
    month: '2026-12',
    limit: 1_000_000,
    usedChars: 412_380,
    okChars: 412_380,
    uncertainChars: 0,
    pendingChars: 0,
    remaining: 587_620,
    percent: 41,
    state: 'ok',
    syntheses: 120,
    failures: 0,
    cacheHits: 0,
    chars: { en: 412_380, ja: 0 },
    resetsAt: '2027-01-01T08:00:00.000Z',
    hardStop: true,
    allowPaid: false,
    ...overrides,
  }
}
