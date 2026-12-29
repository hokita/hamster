import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./firebase', () => ({
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}))

import { api, ApiError } from './api'
import { ResponseShapeError } from './apiParse'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

const emptyBody = async () => {
  throw new SyntaxError('Unexpected end of JSON input')
}

beforeEach(() => {
  mockFetch.mockReset()
})

describe('api.listBookmarks', () => {
  it('fetches bookmarks with an auth header', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: '1',
          url: 'https://example.com',
          title: 'Example',
          isRead: false,
          createdAt: '2024-01-01',
        },
      ],
    })
    const result = await api.listBookmarks()
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer fake-token' }),
      })
    )
    expect(result).toHaveLength(1)
  })

  it('throws when the response is not ok', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500, json: emptyBody })
    await expect(api.listBookmarks()).rejects.toThrow('API error: 500')
  })

  it('rejects a body that is not a list of bookmarks', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ oops: true }) })
    await expect(api.listBookmarks()).rejects.toBeInstanceOf(ResponseShapeError)
  })
})

describe('api.createBookmark', () => {
  it('posts the bookmark and returns the created record', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: '1',
        url: 'https://example.com',
        title: 'Example',
        isRead: false,
        createdAt: '2024-01-01',
      }),
    })
    const result = await api.createBookmark({ url: 'https://example.com' })
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ url: 'https://example.com' }),
      })
    )
    expect(result.title).toBe('Example')
  })
})

describe('api.getBookmark', () => {
  it('fetches a single bookmark by id', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: '1',
        url: 'https://example.com',
        title: 'Example',
        summary: 'A summary.',
        isRead: false,
        createdAt: '2024-01-01',
      }),
    })
    const result = await api.getBookmark('1')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/1'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer fake-token' }),
      })
    )
    expect(result.summary).toBe('A summary.')
  })

  it('throws when the bookmark is not found', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: emptyBody })
    await expect(api.getBookmark('nope')).rejects.toThrow('API error: 404')
  })
})

describe('api.deleteBookmark', () => {
  it('sends a DELETE for the bookmark', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204 })

    await api.deleteBookmark('1')

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/1'),
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({ Authorization: 'Bearer fake-token' }),
      })
    )
  })

  it('resolves on a 204 without trying to parse a body', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204 })

    await expect(api.deleteBookmark('1')).resolves.toBeUndefined()
  })

  it('throws when the delete fails', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500, json: emptyBody })
    await expect(api.deleteBookmark('1')).rejects.toThrow('API error: 500')
  })
})

describe('api.askQuestion', () => {
  it('posts the conversation to the chat endpoint and returns the answer', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ answer: 'The article says X.' }) })
    const messages = [{ role: 'user' as const, text: 'What does it say?' }]
    const result = await api.askQuestion('1', messages)
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/1/chat'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ messages }),
      })
    )
    expect(result.answer).toBe('The article says X.')
  })

  it('throws when answering fails', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 502, json: emptyBody })
    await expect(api.askQuestion('1', [{ role: 'user', text: 'Question?' }])).rejects.toThrow(
      'API error: 502'
    )
  })
})

describe('api.generateSummary', () => {
  it('posts to the summary endpoint and returns the summary', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ summary: 'A summary.' }) })
    const result = await api.generateSummary('1')
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/1/summary'),
      expect.objectContaining({ method: 'POST' })
    )
    expect(result.summary).toBe('A summary.')
  })

  it('throws when generation fails', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 502, json: emptyBody })
    await expect(api.generateSummary('1')).rejects.toThrow('API error: 502')
  })

  it('carries the status and machine-readable code from the error body', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ error: 'Video summary refused', code: 'video_too_long' }),
    })
    const error = await api.generateSummary('1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'video_too_long' })
    expect((error as ApiError).message).toBe('API error: 422')
  })

  it('throws an ApiError with no code when the error body is not JSON', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <')
      },
    })
    const error = await api.generateSummary('1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 502, message: 'API error: 502' })
    expect((error as ApiError).code).toBeUndefined()
  })
})

describe('api.setReadState', () => {
  it('puts the desired state and resolves on a 204 with no body', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204 })

    await expect(api.setReadState('1', true)).resolves.toBeUndefined()

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/1/read'),
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ isRead: true }) })
    )
  })

  it('sends the state to store rather than a bare toggle', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204 })

    await api.setReadState('1', false)

    expect(mockFetch).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ body: JSON.stringify({ isRead: false }) })
    )
  })

  it('throws when the response is not ok', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: emptyBody })

    await expect(api.setReadState('gone', true)).rejects.toThrow('API error: 404')
  })
})

const usage = {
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

describe('api.createAudio', () => {
  it('posts the language and returns the signed url with the usage', async () => {
    const body = { url: 'https://signed', durationSec: 10, expiresAt: 'x', usage }
    mockFetch.mockResolvedValue({ ok: true, json: async () => body })
    await expect(api.createAudio('b1', 'ja')).resolves.toEqual(body)
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/b1/audio'),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ lang: 'ja' }) })
    )
  })

  it('asks for saved audio only when told to', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        url: 'https://a/b.mp3',
        durationSec: 3,
        expiresAt: '2026-01-01',
        usage,
      }),
    })
    await api.createAudio('b1', 'en', { savedOnly: true })
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/bookmarks/b1/audio'),
      expect.objectContaining({ body: JSON.stringify({ lang: 'en', savedOnly: true }) })
    )
  })

  it('keeps the error body so the cap details reach the caller', async () => {
    const body = { code: 'free_tier_cap', chars: 3490, estimateJpy: 17, usage }
    mockFetch.mockResolvedValue({ ok: false, status: 409, json: async () => body })
    const error = await api.createAudio('b1', 'en').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, code: 'free_tier_cap', body })
  })
})

describe('api.getTtsUsage', () => {
  it('reads the usage summary', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => usage })
    await expect(api.getTtsUsage()).resolves.toEqual(usage)
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/tts/usage'),
      expect.anything()
    )
  })
})

describe('api.updateTtsSettings', () => {
  it('puts the settings and returns the usage', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => usage })
    await expect(api.updateTtsSettings({ hardStop: false })).resolves.toEqual(usage)
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/tts/settings'),
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ hardStop: false }) })
    )
  })
})
