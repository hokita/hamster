import { describe, expect, it } from 'vitest'
import type { BookmarkDoc } from './firestore'
import { sourceHash, speechSource } from './speechSource'

function bookmark(fields: Partial<BookmarkDoc>): BookmarkDoc {
  return {
    id: 'b1',
    url: 'https://example.com',
    title: 'T',
    isRead: false,
    createdAt: '2026-12-19T00:00:00.000Z',
    ...fields,
  }
}

describe('speechSource', () => {
  it('reads an English summary in English', () => {
    expect(speechSource(bookmark({ summary: 'An English summary.' }), 'en')).toBe(
      'An English summary.'
    )
  })

  it('reads the stored translation of an English summary in Japanese', () => {
    const b = bookmark({ summary: 'An English summary.', summaryTranslation: '日本語の要約です。' })
    expect(speechSource(b, 'ja')).toBe('日本語の要約です。')
  })

  it('reads a Japanese summary in Japanese', () => {
    expect(speechSource(bookmark({ summary: '日本語の要約です。' }), 'ja')).toBe(
      '日本語の要約です。'
    )
  })

  it('has no English source for a Japanese summary', () => {
    expect(speechSource(bookmark({ summary: '日本語の要約です。' }), 'en')).toBeNull()
  })

  it('has no Japanese source for an English summary without a translation', () => {
    expect(speechSource(bookmark({ summary: 'An English summary.' }), 'ja')).toBeNull()
  })

  it('has no source without a summary', () => {
    expect(speechSource(bookmark({}), 'en')).toBeNull()
    expect(speechSource(bookmark({}), 'ja')).toBeNull()
  })
})

describe('sourceHash', () => {
  it('is the first 16 hex characters of the sha256', () => {
    expect(sourceHash('abc')).toBe('ba7816bf8f01cfea')
  })
})
