import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import express from 'express'

vi.mock('../services/firestore', () => ({
  getBookmark: vi.fn(),
  deleteBookmark: vi.fn(),
  listBookmarks: vi.fn(),
}))

import { createBookmarksRouter } from './bookmarks'
import type { AudioFeature } from './bookmarks'
import { createTtsUsageRouter } from './ttsUsage'
import * as db from '../services/firestore'
import type { BookmarkDoc } from '../services/firestore'
import {
  BookmarkGoneError,
  NoSpeechSourceError,
  SourceChangedError,
} from '../services/audioGeneration'
import { SynthesisError } from '../services/tts'
import { CapReachedError } from '../services/ttsUsageStore'
import type { UsageSummary } from '../services/ttsUsageStore'

const NOW = new Date('2026-12-19T00:00:00.000Z')

const usageSummary: UsageSummary = {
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
  cacheHits: 3,
  chars: { en: 300_000, ja: 112_380 },
  resetsAt: '2027-01-01T08:00:00.000Z',
  hardStop: true,
  allowPaid: false,
}

const bookmark: BookmarkDoc = {
  id: 'b1',
  url: 'https://example.com',
  title: 'T',
  summary: 'An English summary.',
  isRead: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  audio: {
    en: {
      path: 'audio/b1/en-h.mp3',
      sourceHash: 'h',
      durationSec: 10,
      createdAt: '2026-12-18T00:00:00.000Z',
    },
  },
}

function feature() {
  return {
    generator: { getOrCreate: vi.fn(), getSaved: vi.fn() },
    store: {
      save: vi.fn(),
      signedUrl: vi.fn(async () => 'https://signed.example/a'),
      remove: vi.fn(),
      removeAll: vi.fn(async () => undefined),
    },
    usage: {
      reserve: vi.fn(),
      settle: vi.fn(),
      recordCacheHit: vi.fn(),
      getUsage: vi.fn(async () => usageSummary),
      updateSettings: vi.fn(async () => usageSummary),
    },
  }
}

function appWith(audio: AudioFeature | null) {
  const app = express()
  app.use(express.json())
  app.use('/api/bookmarks', createBookmarksRouter({ audio, now: () => NOW }))
  app.use('/api/tts', createTtsUsageRouter({ usage: audio?.usage ?? null }))
  return app
}

const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

let audio: ReturnType<typeof feature>

beforeEach(() => {
  vi.clearAllMocks()
  audio = feature()
  vi.mocked(db.getBookmark).mockResolvedValue(bookmark)
  vi.mocked(db.deleteBookmark).mockResolvedValue(undefined)
})

describe('POST /api/bookmarks/:id/audio', () => {
  it('answers 503 when read-aloud is disabled', async () => {
    const res = await request(appWith(null)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('audio_disabled')
  })

  it.each([{}, { lang: 'fr' }, { lang: 1 }])('answers 400 for a bad lang: %j', async (body) => {
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send(body)
    expect(res.status).toBe(400)
    expect(audio.generator.getOrCreate).not.toHaveBeenCalled()
  })

  it('answers 404 for an unknown bookmark', async () => {
    vi.mocked(db.getBookmark).mockResolvedValue(null)
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(404)
  })

  it('returns a signed url, the duration, the expiry and the usage', async () => {
    audio.generator.getOrCreate.mockResolvedValue(bookmark.audio?.en)

    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      url: 'https://signed.example/a',
      durationSec: 10,
      expiresAt: '2026-12-19T01:00:00.000Z',
      usage: usageSummary,
    })
    expect(audio.generator.getOrCreate).toHaveBeenCalledWith(bookmark, 'en')
    expect(audio.store.signedUrl).toHaveBeenCalledWith('audio/b1/en-h.mp3', 3600)
  })

  it.each([
    { lang: 'en', savedOnly: 'yes' },
    { lang: 'en', savedOnly: 1 },
    { lang: 'en', savedOnly: null },
  ])('answers 400 for a non-boolean savedOnly: %j', async (body) => {
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send(body)
    expect(res.status).toBe(400)
    expect(audio.generator.getSaved).not.toHaveBeenCalled()
    expect(audio.generator.getOrCreate).not.toHaveBeenCalled()
  })

  it('returns saved audio without generating when savedOnly is set', async () => {
    audio.generator.getSaved.mockResolvedValue(bookmark.audio?.en)

    const res = await request(appWith(audio))
      .post('/api/bookmarks/b1/audio')
      .send({ lang: 'en', savedOnly: true })

    expect(res.status).toBe(200)
    expect(res.body.url).toBe('https://signed.example/a')
    expect(audio.generator.getSaved).toHaveBeenCalledWith(bookmark, 'en')
    expect(audio.generator.getOrCreate).not.toHaveBeenCalled()
  })

  it('answers 409 not_saved with no reservation or synthesis when nothing is saved', async () => {
    audio.generator.getSaved.mockResolvedValue(null)

    const res = await request(appWith(audio))
      .post('/api/bookmarks/b1/audio')
      .send({ lang: 'en', savedOnly: true })

    expect(res.status).toBe(409)
    expect(res.body.code).toBe('not_saved')
    expect(audio.generator.getOrCreate).not.toHaveBeenCalled()
    expect(audio.usage.reserve).not.toHaveBeenCalled()
    expect(audio.store.signedUrl).not.toHaveBeenCalled()
  })

  it('generates as usual when savedOnly is false', async () => {
    audio.generator.getOrCreate.mockResolvedValue(bookmark.audio?.en)

    const res = await request(appWith(audio))
      .post('/api/bookmarks/b1/audio')
      .send({ lang: 'en', savedOnly: false })

    expect(res.status).toBe(200)
    expect(audio.generator.getSaved).not.toHaveBeenCalled()
  })

  it('answers 409 no_source when there is no text in that language', async () => {
    audio.generator.getOrCreate.mockRejectedValue(new NoSpeechSourceError())
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'ja' })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('no_source')
  })

  it('answers 409 free_tier_cap with the chars, a yen estimate and the usage', async () => {
    audio.generator.getOrCreate.mockRejectedValue(new CapReachedError(usageSummary, 3490))
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(409)
    expect(res.body).toMatchObject({
      code: 'free_tier_cap',
      chars: 3490,
      estimateJpy: 17,
      usage: usageSummary,
    })
  })

  it('answers 404 when the bookmark vanished during generation', async () => {
    audio.generator.getOrCreate.mockRejectedValue(new BookmarkGoneError())
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(404)
  })

  it('answers 409 source_changed when the summary changed during generation', async () => {
    audio.generator.getOrCreate.mockRejectedValue(new SourceChangedError())
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('source_changed')
  })

  it('answers 502 when synthesis fails', async () => {
    audio.generator.getOrCreate.mockRejectedValue(
      new SynthesisError('x', 'UNAVAILABLE', { okChars: 0, uncertainChars: 1, rejectedChars: 0 })
    )
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(502)
    expect(res.body.code).toBe('synthesis_failed')
  })

  it('answers 502 when the audio cannot be stored or signed', async () => {
    audio.generator.getOrCreate.mockResolvedValue(bookmark.audio?.en)
    audio.store.signedUrl.mockRejectedValue(new Error('signBlob denied'))
    const res = await request(appWith(audio)).post('/api/bookmarks/b1/audio').send({ lang: 'en' })
    expect(res.status).toBe(502)
    expect(consoleError).toHaveBeenCalled()
  })
})

describe('GET /api/bookmarks/:id', () => {
  it('does not expose the audio pointer', async () => {
    const res = await request(appWith(audio)).get('/api/bookmarks/b1')
    expect(res.status).toBe(200)
    expect(res.body).not.toHaveProperty('audio')
  })
})

describe('GET /api/bookmarks', () => {
  it('does not expose the audio pointer', async () => {
    vi.mocked(db.listBookmarks).mockResolvedValue([bookmark])
    const res = await request(appWith(audio)).get('/api/bookmarks')
    expect(res.body[0]).not.toHaveProperty('audio')
  })
})

describe('DELETE /api/bookmarks/:id', () => {
  it('removes the bookmark audio after deleting it', async () => {
    const res = await request(appWith(audio)).delete('/api/bookmarks/b1')
    expect(res.status).toBe(204)
    expect(audio.store.removeAll).toHaveBeenCalledWith('b1')
  })

  it('still answers 204 when removing the audio fails', async () => {
    audio.store.removeAll.mockRejectedValue(new Error('gcs down'))
    const res = await request(appWith(audio)).delete('/api/bookmarks/b1')
    expect(res.status).toBe(204)
    expect(consoleError).toHaveBeenCalled()
  })

  it('does not touch audio when the delete fails', async () => {
    vi.mocked(db.deleteBookmark).mockRejectedValue(new Error('firestore down'))
    const res = await request(appWith(audio)).delete('/api/bookmarks/b1')
    expect(res.status).toBe(500)
    expect(audio.store.removeAll).not.toHaveBeenCalled()
  })
})

describe('GET /api/tts/usage', () => {
  it('returns the usage summary', async () => {
    const res = await request(appWith(audio)).get('/api/tts/usage')
    expect(res.status).toBe(200)
    expect(res.body).toEqual(usageSummary)
  })

  it('answers 503 when read-aloud is disabled', async () => {
    const res = await request(appWith(null)).get('/api/tts/usage')
    expect(res.status).toBe(503)
  })

  it('answers 500 when the usage cannot be read', async () => {
    audio.usage.getUsage.mockRejectedValue(new Error('firestore down'))
    const res = await request(appWith(audio)).get('/api/tts/usage')
    expect(res.status).toBe(500)
  })
})

describe('PUT /api/tts/settings', () => {
  it('updates the settings and returns the usage', async () => {
    const res = await request(appWith(audio))
      .put('/api/tts/settings')
      .send({ hardStop: false, allowPaidThisMonth: true })
    expect(res.status).toBe(200)
    expect(res.body).toEqual(usageSummary)
    expect(audio.usage.updateSettings).toHaveBeenCalledWith({
      hardStop: false,
      allowPaidThisMonth: true,
    })
  })

  it.each([{}, { hardStop: 'no' }, { allowPaidThisMonth: 1 }, { hardStop: true, other: true }, []])(
    'answers 400 for %j',
    async (body) => {
      const res = await request(appWith(audio)).put('/api/tts/settings').send(body)
      expect(res.status).toBe(400)
      expect(audio.usage.updateSettings).not.toHaveBeenCalled()
    }
  )

  it('answers 503 when read-aloud is disabled', async () => {
    const res = await request(appWith(null)).put('/api/tts/settings').send({ hardStop: true })
    expect(res.status).toBe(503)
  })
})
