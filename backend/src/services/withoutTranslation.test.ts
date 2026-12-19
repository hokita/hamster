import { describe, expect, it } from 'vitest'
import type { BookmarkDoc } from './firestore'
import { withoutAudio, withoutTranslation } from './withoutTranslation'

const bookmark: BookmarkDoc = {
  id: 'b1',
  url: 'https://example.com',
  title: 'T',
  summary: 'S',
  summaryTranslation: 'J',
  isRead: false,
  createdAt: '2026-12-19T00:00:00.000Z',
  audio: {
    en: {
      path: 'audio/b1/en-h.mp3',
      sourceHash: 'h',
      durationSec: 10,
      createdAt: '2026-12-19T00:00:00.000Z',
    },
  },
}

describe('withoutTranslation', () => {
  it('drops the translation and the audio pointer', () => {
    const out = withoutTranslation(bookmark)
    expect(out).not.toHaveProperty('summaryTranslation')
    expect(out).not.toHaveProperty('audio')
    expect(out.summary).toBe('S')
  })
})

describe('withoutAudio', () => {
  it('drops only the audio pointer', () => {
    const out = withoutAudio(bookmark)
    expect(out).not.toHaveProperty('audio')
    expect(out.summaryTranslation).toBe('J')
  })
})
