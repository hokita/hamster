import { describe, expect, it } from 'vitest'
import {
  ResponseShapeError,
  parseAnswer,
  parseCapDetails,
  parseAudioResult,
  parseBookmark,
  parseBookmarks,
  parseGenerated,
  parseUsageSummary,
} from './apiParse'

const bookmark = {
  id: '1',
  url: 'https://example.com',
  title: 'Example',
  isRead: false,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const usage = {
  month: '2026-12',
  limit: 1_000_000,
  usedChars: 120_000,
  okChars: 119_000,
  uncertainChars: 500,
  pendingChars: 500,
  remaining: 880_000,
  percent: 12,
  state: 'ok',
  syntheses: 30,
  failures: 1,
  cacheHits: 4,
  chars: { en: 100_000, ja: 20_000 },
  resetsAt: '2027-01-01T08:00:00.000Z',
  hardStop: true,
  allowPaid: false,
}

describe('parseBookmarks', () => {
  it('accepts a list of bookmarks', () => {
    expect(parseBookmarks([bookmark])).toEqual([bookmark])
  })

  it('rejects a body that is not a list', () => {
    expect(() => parseBookmarks({ oops: true })).toThrow(ResponseShapeError)
  })

  it('rejects an item without isRead', () => {
    const withoutIsRead = Object.fromEntries(
      Object.entries(bookmark).filter(([key]) => key !== 'isRead')
    )
    expect(() => parseBookmarks([withoutIsRead])).toThrow(ResponseShapeError)
  })

  it('rejects labels that are not strings', () => {
    expect(() => parseBookmarks([{ ...bookmark, labels: [1] }])).toThrow(ResponseShapeError)
  })
})

describe('parseBookmark', () => {
  it('keeps the optional fields that are present and well typed', () => {
    const full = {
      ...bookmark,
      faviconUrl: 'https://example.com/f.ico',
      summary: 'Summary.',
      shortSummary: 'Short.',
      summaryTranslation: '要約。',
      labels: ['a', 'b'],
      videoId: 'O_zcc6Xl12g',
      videoSummaryState: { status: 'failed', code: 'video_too_long', updatedAt: '2026-01-01' },
    }
    expect(parseBookmark(full)).toEqual(full)
  })

  it('rejects a title that is not a string', () => {
    expect(() => parseBookmark({ ...bookmark, title: 3 })).toThrow(ResponseShapeError)
  })

  it('rejects an unknown video summary status', () => {
    expect(() =>
      parseBookmark({ ...bookmark, videoSummaryState: { status: 'done', updatedAt: 'x' } })
    ).toThrow(ResponseShapeError)
  })
})

describe('parseUsageSummary', () => {
  it('accepts a usage summary', () => {
    expect(parseUsageSummary(usage)).toEqual(usage)
  })

  it('rejects an unknown state', () => {
    expect(() => parseUsageSummary({ ...usage, state: 'bad' })).toThrow(ResponseShapeError)
  })

  it('rejects missing per-language counts', () => {
    expect(() => parseUsageSummary({ ...usage, chars: { en: 1 } })).toThrow(ResponseShapeError)
  })
})

describe('parseAudioResult', () => {
  it('accepts an audio result with its usage', () => {
    const audio = { url: 'https://a/b.mp3', durationSec: 12, expiresAt: '2026-01-01', usage }
    expect(parseAudioResult(audio)).toEqual(audio)
  })

  it('rejects an audio result without a url', () => {
    expect(() => parseAudioResult({ durationSec: 12, expiresAt: 'x', usage })).toThrow(
      ResponseShapeError
    )
  })
})

describe('parseGenerated', () => {
  it('accepts a summary with its short summary and labels', () => {
    const generated = { summary: 'S', shortSummary: 'T', labels: ['x'] }
    expect(parseGenerated(generated)).toEqual(generated)
  })

  it('accepts a summary alone', () => {
    expect(parseGenerated({ summary: 'S' })).toEqual({ summary: 'S' })
  })

  it('rejects a body without a summary', () => {
    expect(() => parseGenerated({ labels: [] })).toThrow(ResponseShapeError)
  })
})

describe('parseAnswer', () => {
  it('accepts an answer', () => {
    expect(parseAnswer({ answer: 'Yes.' })).toEqual({ answer: 'Yes.' })
  })

  it('rejects a body without an answer', () => {
    expect(() => parseAnswer(null)).toThrow(ResponseShapeError)
  })
})

describe('parseCapDetails', () => {
  const cap = { code: 'free_tier_cap', chars: 3490, estimateJpy: 17, usage }

  it('reads the details of a free-tier cap refusal', () => {
    expect(parseCapDetails(cap)).toEqual(cap)
  })

  it('returns null for another error code', () => {
    expect(parseCapDetails({ ...cap, code: 'no_source' })).toBeNull()
  })

  it('returns null when the usage is malformed', () => {
    expect(parseCapDetails({ ...cap, usage: {} })).toBeNull()
  })

  it('returns null for a missing body', () => {
    expect(parseCapDetails(undefined)).toBeNull()
  })
})
