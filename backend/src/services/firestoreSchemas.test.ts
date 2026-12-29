import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { parseBookmarkDoc, parseMonthlyDoc, parseSettingsDoc } from './firestoreSchemas'

const createdAt = Timestamp.fromDate(new Date('2026-01-01T00:00:00.000Z'))
const updatedAt = Timestamp.fromDate(new Date('2026-01-02T00:00:00.000Z'))
const base = { url: 'https://example.com', title: 'Example', createdAt }
const audioMeta = { path: 'audio/1/en.mp3', sourceHash: 'h', durationSec: 12, createdAt }

describe('parseBookmarkDoc', () => {
  it('reads a complete document', () => {
    expect(
      parseBookmarkDoc('1', {
        ...base,
        faviconUrl: 'https://example.com/f.ico',
        summary: 'S',
        shortSummary: 'T',
        summaryTranslation: 'J',
        labels: ['a'],
        isRead: true,
        videoSummaryState: { status: 'failed', code: 'video_too_long', updatedAt },
        audio: { en: audioMeta },
      })
    ).toEqual({
      id: '1',
      url: 'https://example.com',
      title: 'Example',
      faviconUrl: 'https://example.com/f.ico',
      summary: 'S',
      shortSummary: 'T',
      summaryTranslation: 'J',
      labels: ['a'],
      isRead: true,
      videoSummaryState: {
        status: 'failed',
        code: 'video_too_long',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
      audio: {
        en: {
          path: 'audio/1/en.mp3',
          sourceHash: 'h',
          durationSec: 12,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      },
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('reads a missing isRead as false', () => {
    expect(parseBookmarkDoc('1', base)?.isRead).toBe(false)
  })

  it('reads a non-boolean isRead as false', () => {
    expect(parseBookmarkDoc('1', { ...base, isRead: 'true' })?.isRead).toBe(false)
  })

  it('keeps the string labels and drops only the non-string elements', () => {
    expect(parseBookmarkDoc('1', { ...base, labels: ['a', 2, null, 'b'] })?.labels).toEqual([
      'a',
      'b',
    ])
  })

  it('reads labels with no string elements as an empty list', () => {
    expect(parseBookmarkDoc('1', { ...base, labels: [2] })?.labels).toEqual([])
  })

  it('drops a labels field that is not an array', () => {
    expect(parseBookmarkDoc('1', { ...base, labels: 'a' })).not.toHaveProperty('labels')
  })

  it('drops a video summary state with an unknown code', () => {
    const doc = { ...base, videoSummaryState: { status: 'failed', code: 'nope', updatedAt } }
    expect(parseBookmarkDoc('1', doc)).not.toHaveProperty('videoSummaryState')
  })

  it('drops a video summary state without a timestamp', () => {
    const doc = { ...base, videoSummaryState: { status: 'running', updatedAt: 'yesterday' } }
    expect(parseBookmarkDoc('1', doc)).not.toHaveProperty('videoSummaryState')
  })

  it('drops only the malformed language of the saved audio', () => {
    const doc = { ...base, audio: { en: { ...audioMeta, durationSec: 'long' }, ja: audioMeta } }
    expect(Object.keys(parseBookmarkDoc('1', doc)?.audio ?? {})).toEqual(['ja'])
  })

  it('drops audio when no language is readable', () => {
    const doc = { ...base, audio: { en: { path: 3 } } }
    expect(parseBookmarkDoc('1', doc)).not.toHaveProperty('audio')
  })

  it('drops optional text fields of the wrong type', () => {
    expect(parseBookmarkDoc('1', { ...base, summary: 5 })).not.toHaveProperty('summary')
  })

  it('returns null without a url, title or createdAt', () => {
    expect(parseBookmarkDoc('1', { ...base, url: undefined })).toBeNull()
    expect(parseBookmarkDoc('1', { ...base, title: 1 })).toBeNull()
    expect(parseBookmarkDoc('1', { ...base, createdAt: '2026-01-01' })).toBeNull()
    expect(parseBookmarkDoc('1', undefined)).toBeNull()
  })
})

describe('parseMonthlyDoc', () => {
  it('reads counters that are not finite numbers as 0', () => {
    expect(parseMonthlyDoc({ okChars: 'x', pendingChars: 3, chars: { en: 1 } })).toEqual({
      okChars: 0,
      uncertainChars: 0,
      pendingChars: 3,
      syntheses: 0,
      failures: 0,
      cacheHits: 0,
      chars: { en: 1, ja: 0 },
    })
  })

  it('reads a missing document as all zero', () => {
    expect(parseMonthlyDoc(undefined).okChars).toBe(0)
    expect(parseMonthlyDoc('broken').chars).toEqual({ en: 0, ja: 0 })
  })
})

describe('parseSettingsDoc', () => {
  it('keeps a boolean hardStop and a string allowPaidMonth', () => {
    expect(parseSettingsDoc({ hardStop: false, allowPaidMonth: '2026-12' })).toEqual({
      hardStop: false,
      allowPaidMonth: '2026-12',
    })
  })

  it('drops fields of the wrong type', () => {
    expect(parseSettingsDoc({ hardStop: 'no', allowPaidMonth: null })).toEqual({})
    expect(parseSettingsDoc(undefined)).toEqual({})
  })
})
