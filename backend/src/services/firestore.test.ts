import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGet = vi.fn()
const mockAdd = vi.fn()
const mockOrderBy = vi.fn(() => ({ get: mockGet }))
const mockDocGet = vi.fn()
const mockUpdate = vi.fn()
const mockDelete = vi.fn()
const mockDoc = vi.fn<(id: string) => object>(() => ({
  get: mockDocGet,
  update: mockUpdate,
  delete: mockDelete,
}))
const mockSelect = vi.fn(() => ({ get: mockGet }))
const mockCollection = vi.fn((name: string) => ({
  orderBy: mockOrderBy,
  add: mockAdd,
  doc: (id: string) => ({ ...mockDoc(id), path: `${name}/${id}` }),
  select: mockSelect,
}))
const mockBatchSet = vi.fn()
const mockBatchUpdate = vi.fn()
const mockBatchDelete = vi.fn()
const mockBatchCommit = vi.fn()
const mockBatch = vi.fn(() => ({
  set: mockBatchSet,
  update: mockBatchUpdate,
  delete: mockBatchDelete,
  commit: mockBatchCommit,
}))
const mockTxGet = vi.fn()
const mockTxSet = vi.fn()
const mockTxUpdate = vi.fn()
const mockRunTransaction = vi.fn((fn: (tx: unknown) => unknown) =>
  fn({ get: mockTxGet, set: mockTxSet, update: mockTxUpdate })
)
const fixedDate = new Date('2024-01-01T00:00:00.000Z')

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    collection: mockCollection,
    batch: mockBatch,
    runTransaction: mockRunTransaction,
  }),
  Timestamp: {
    now: () => ({ toDate: () => fixedDate }),
    fromMillis: (ms: number) => ({ toMillis: () => ms }),
  },
  FieldValue: { delete: () => 'DELETE_SENTINEL' },
}))

import {
  listBookmarks,
  createBookmark,
  getBookmark,
  updateSummary,
  updateLabels,
  listAllLabels,
  deleteBookmark,
  setReadState,
  getTranscript,
  saveVideoSummary,
  setVideoSummaryState,
  takeSummarySlot,
  storeSummaryTranslation,
} from './firestore'

beforeEach(() => {
  vi.clearAllMocks()
  mockAdd.mockResolvedValue({ id: 'new-id' })
  mockBatchCommit.mockResolvedValue(undefined)
})

describe('listBookmarks', () => {
  it('skips a document with a malformed createdAt instead of failing the whole list', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'good',
          data: () => ({
            url: 'https://example.com',
            title: 'Good',
            createdAt: { toDate: () => new Date('2024-01-01T00:00:00.000Z') },
          }),
        },
        {
          id: 'bad',
          data: () => ({
            url: 'https://example.com',
            title: 'Bad',
            createdAt: 'not-a-timestamp',
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('good')
  })
})

describe('createBookmark', () => {
  it('persists faviconUrl when one was resolved', async () => {
    const result = await createBookmark(
      'https://example.com',
      'Example',
      'https://example.com/f.ico'
    )

    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({ faviconUrl: 'https://example.com/f.ico' })
    )
    expect(result.faviconUrl).toBe('https://example.com/f.ico')
  })

  it('omits the faviconUrl key entirely when null, since Firestore rejects undefined', async () => {
    const result = await createBookmark('https://example.com', 'Example', null)

    expect(mockAdd).toHaveBeenCalledTimes(1)
    expect(Object.keys(mockAdd.mock.calls[0][0])).not.toContain('faviconUrl')
    expect(result).not.toHaveProperty('faviconUrl')
  })

  it('omits the faviconUrl key when the argument is not supplied at all', async () => {
    await createBookmark('https://example.com', 'Example')

    expect(Object.keys(mockAdd.mock.calls[0][0])).not.toContain('faviconUrl')
  })
})

describe('listBookmarks faviconUrl handling', () => {
  it('returns faviconUrl when the document has one', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'a',
          data: () => ({
            url: 'https://example.com',
            title: 'A',
            faviconUrl: 'https://example.com/f.ico',
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result[0].faviconUrl).toBe('https://example.com/f.ico')
  })

  it('still returns documents saved before faviconUrl existed', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'legacy',
          data: () => ({
            url: 'https://example.com',
            title: 'Legacy',
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('legacy')
    expect(result[0].faviconUrl).toBeUndefined()
  })

  it('ignores a non-string faviconUrl rather than dropping the document', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'weird',
          data: () => ({
            url: 'https://example.com',
            title: 'Weird',
            faviconUrl: 42,
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].faviconUrl).toBeUndefined()
  })
})

describe('getBookmark', () => {
  it('returns the bookmark when the document exists', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'abc',
      data: () => ({
        url: 'https://example.com',
        title: 'Example',
        summary: 'A summary.',
        createdAt: { toDate: () => fixedDate },
      }),
    })

    const bookmark = await getBookmark('abc')

    expect(mockDoc).toHaveBeenCalledWith('abc')
    expect(bookmark).toEqual({
      id: 'abc',
      url: 'https://example.com',
      title: 'Example',
      summary: 'A summary.',
      isRead: false,
      createdAt: '2024-01-01T00:00:00.000Z',
    })
  })

  it('returns null when the document does not exist', async () => {
    mockDocGet.mockResolvedValue({ exists: false, id: 'missing', data: () => undefined })

    await expect(getBookmark('missing')).resolves.toBeNull()
  })

  it('returns null when the document is missing required fields', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'broken',
      data: () => ({ title: 'No URL', createdAt: { toDate: () => fixedDate } }),
    })

    await expect(getBookmark('broken')).resolves.toBeNull()
  })

  it('omits summary for a document saved before the field existed', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'legacy',
      data: () => ({
        url: 'https://example.com',
        title: 'Legacy',
        createdAt: { toDate: () => fixedDate },
      }),
    })

    const bookmark = await getBookmark('legacy')

    expect(bookmark).not.toHaveProperty('summary')
  })
})

describe('updateSummary', () => {
  it('writes the summary and clears any labels from the previous page version', async () => {
    mockUpdate.mockResolvedValue(undefined)

    await updateSummary('abc', 'A summary.')

    expect(mockDoc).toHaveBeenCalledWith('abc')
    expect(mockUpdate).toHaveBeenCalledWith({
      summary: 'A summary.',
      shortSummary: 'DELETE_SENTINEL',
      labels: 'DELETE_SENTINEL',
      summaryTranslation: 'DELETE_SENTINEL',
      audio: 'DELETE_SENTINEL',
    })
  })
})

describe('deleteBookmark', () => {
  it('deletes the bookmark and its transcript in one batch', async () => {
    await deleteBookmark('abc')

    expect(mockBatchDelete).toHaveBeenCalledTimes(2)
    expect(mockBatchDelete).toHaveBeenCalledWith(expect.objectContaining({ path: 'bookmarks/abc' }))
    expect(mockBatchDelete).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'transcripts/abc' })
    )
    expect(mockBatchCommit).toHaveBeenCalledTimes(1)
  })

  it('propagates a Firestore failure to the caller', async () => {
    mockBatchCommit.mockRejectedValue(new Error('firestore down'))

    await expect(deleteBookmark('abc')).rejects.toThrow('firestore down')
  })
})

describe('listBookmarks summary handling', () => {
  it('returns the summary when a document has one', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'a',
          data: () => ({
            url: 'https://example.com',
            title: 'A',
            summary: 'A summary.',
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result[0].summary).toBe('A summary.')
  })

  it('still returns documents saved before summary existed', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'legacy',
          data: () => ({
            url: 'https://example.com',
            title: 'Legacy',
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].summary).toBeUndefined()
  })

  it('ignores a non-string summary rather than dropping the document', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'weird',
          data: () => ({
            url: 'https://example.com',
            title: 'Weird',
            summary: 42,
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].summary).toBeUndefined()
  })
})

describe('updateLabels', () => {
  it('writes the labels array onto the document', async () => {
    mockUpdate.mockResolvedValue(undefined)

    await updateLabels('abc', ['typescript', 'testing'])

    expect(mockDoc).toHaveBeenCalledWith('abc')
    expect(mockUpdate).toHaveBeenCalledWith({ labels: ['typescript', 'testing'] })
  })
})

describe('listAllLabels', () => {
  it('returns the sorted, deduplicated union across documents', async () => {
    mockGet.mockResolvedValue({
      docs: [
        { id: 'a', data: () => ({ labels: ['typescript', 'testing'] }) },
        { id: 'b', data: () => ({ labels: ['react', 'typescript'] }) },
      ],
    })

    await expect(listAllLabels()).resolves.toEqual(['react', 'testing', 'typescript'])
    expect(mockSelect).toHaveBeenCalledWith('labels')
  })

  it('tolerates documents without labels or with a malformed labels field', async () => {
    mockGet.mockResolvedValue({
      docs: [
        { id: 'legacy', data: () => ({}) },
        { id: 'weird', data: () => ({ labels: 'not-an-array' }) },
        { id: 'mixed', data: () => ({ labels: ['ok', 42] }) },
      ],
    })

    await expect(listAllLabels()).resolves.toEqual(['ok'])
  })

  it('caps the vocabulary at the 100 most frequent labels', async () => {
    const many = Array.from({ length: 110 }, (_, i) => `a${String(i + 1).padStart(3, '0')}`)
    mockGet.mockResolvedValue({
      docs: [
        { id: 'a', data: () => ({ labels: many }) },
        { id: 'b', data: () => ({ labels: ['zpop'] }) },
        { id: 'c', data: () => ({ labels: ['zpop'] }) },
      ],
    })

    const result = await listAllLabels()

    expect(result).toHaveLength(100)
    expect(result).toContain('zpop')
    expect(result).toContain('a001')
    expect(result).not.toContain('a110')
  })
})

describe('bookmark labels handling', () => {
  it('returns labels when a document has them', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'a',
          data: () => ({
            url: 'https://example.com',
            title: 'A',
            labels: ['typescript'],
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result[0].labels).toEqual(['typescript'])
  })

  it('still returns documents saved before labels existed', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'legacy',
          data: () => ({
            url: 'https://example.com',
            title: 'Legacy',
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0]).not.toHaveProperty('labels')
  })

  it('keeps the document and its string labels when labels hold a non-string', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'weird',
          data: () => ({
            url: 'https://example.com',
            title: 'Weird',
            labels: ['ok', 42],
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].labels).toEqual(['ok'])
  })
})

describe('read flag', () => {
  it('stores isRead: false on a new bookmark rather than leaving the field absent', async () => {
    const result = await createBookmark('https://example.com', 'Example')

    expect(mockAdd).toHaveBeenCalledWith(expect.objectContaining({ isRead: false }))
    expect(result.isRead).toBe(false)
  })

  it('reads a stored isRead: true back', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'abc',
      data: () => ({
        url: 'https://example.com',
        title: 'Example',
        isRead: true,
        createdAt: { toDate: () => fixedDate },
      }),
    })

    await expect(getBookmark('abc')).resolves.toMatchObject({ isRead: true })
  })

  it('reports a document saved before the field existed as unread', async () => {
    mockGet.mockResolvedValue({
      docs: [
        {
          id: 'legacy',
          data: () => ({
            url: 'https://example.com',
            title: 'Legacy',
            createdAt: { toDate: () => fixedDate },
          }),
        },
      ],
    })

    const result = await listBookmarks()

    expect(result).toHaveLength(1)
    expect(result[0].isRead).toBe(false)
  })

  it('reports a non-boolean isRead as unread rather than as whatever it is truthy for', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'weird',
      data: () => ({
        url: 'https://example.com',
        title: 'Weird',
        isRead: 'yes',
        createdAt: { toDate: () => fixedDate },
      }),
    })

    await expect(getBookmark('weird')).resolves.toMatchObject({ isRead: false })
  })
})

describe('setReadState', () => {
  it('writes the flag and reports success', async () => {
    mockUpdate.mockResolvedValue(undefined)

    await expect(setReadState('abc', true)).resolves.toBe(true)

    expect(mockDoc).toHaveBeenCalledWith('abc')
    expect(mockUpdate).toHaveBeenCalledWith({ isRead: true })
  })

  it('writes false as readily as true, so unmarking is the same one write', async () => {
    mockUpdate.mockResolvedValue(undefined)

    await expect(setReadState('abc', false)).resolves.toBe(true)

    expect(mockUpdate).toHaveBeenCalledWith({ isRead: false })
  })

  it('reports a missing bookmark instead of throwing, from the write itself', async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error('no document to update'), { code: 5 }))

    await expect(setReadState('gone', true)).resolves.toBe(false)
  })

  it('propagates any other Firestore failure rather than reporting it as missing', async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error('permission denied'), { code: 7 }))

    await expect(setReadState('abc', true)).rejects.toThrow('permission denied')
  })
})

describe('separate summary storage', () => {
  it('writes both summaries atomically while clearing old labels', async () => {
    mockUpdate.mockResolvedValue(undefined)
    await updateSummary('abc', 'Detailed summary.', 'Short summary.')
    expect(mockUpdate).toHaveBeenCalledWith({
      summary: 'Detailed summary.',
      shortSummary: 'Short summary.',
      labels: 'DELETE_SENTINEL',
      summaryTranslation: 'DELETE_SENTINEL',
      audio: 'DELETE_SENTINEL',
    })
  })

  it.each(['A short summary.', undefined, 42])(
    'reads the optional short summary safely: %s',
    async (shortSummary) => {
      const data = {
        url: 'https://example.com',
        title: 'Example',
        summary: 'Detailed summary.',
        shortSummary,
        createdAt: { toDate: () => fixedDate },
      }
      mockDocGet.mockResolvedValue({ exists: true, id: 'abc', data: () => data })
      mockGet.mockResolvedValue({ docs: [{ id: 'abc', data: () => data }] })

      for (const bookmark of [await getBookmark('abc'), ...(await listBookmarks())]) {
        expect(bookmark?.summary).toBe('Detailed summary.')
        expect(bookmark?.shortSummary).toBe(
          typeof shortSummary === 'string' ? shortSummary : undefined
        )
      }
    }
  )
})

describe('getTranscript', () => {
  it('returns the stored transcript', async () => {
    mockDocGet.mockResolvedValue({ exists: true, data: () => ({ transcript: 'hello' }) })

    expect(await getTranscript('abc')).toBe('hello')
    expect(mockCollection).toHaveBeenCalledWith('transcripts')
    expect(mockDoc).toHaveBeenCalledWith('abc')
  })

  it('returns null when there is no transcript document', async () => {
    mockDocGet.mockResolvedValue({ exists: false, data: () => undefined })

    expect(await getTranscript('abc')).toBeNull()
  })

  it('returns null when the transcript is not a string', async () => {
    mockDocGet.mockResolvedValue({ exists: true, data: () => ({ transcript: 42 }) })

    expect(await getTranscript('abc')).toBeNull()
  })
})

describe('saveVideoSummary', () => {
  const data = {
    videoId: 'vid1',
    transcript: 'T',
    summary: 'S',
    model: 'gemini-3.8-flash',
    shortSummary: 'SS',
    title: 'Talk',
  }

  it('writes transcript and bookmark fields in one batch', async () => {
    await saveVideoSummary('abc', data)

    expect(mockBatch).toHaveBeenCalledTimes(1)
    expect(mockBatchSet).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'transcripts/abc' }),
      { videoId: 'vid1', transcript: 'T', model: 'gemini-3.8-flash', createdAt: expect.anything() }
    )
    expect(mockBatchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'bookmarks/abc' }),
      {
        summary: 'S',
        shortSummary: 'SS',
        labels: 'DELETE_SENTINEL',
        summaryTranslation: 'DELETE_SENTINEL',
        audio: 'DELETE_SENTINEL',
        videoSummaryState: 'DELETE_SENTINEL',
        title: 'Talk',
      }
    )
    expect(mockBatchCommit).toHaveBeenCalledTimes(1)
  })

  it('deletes the short summary and leaves the title alone when they are not given', async () => {
    await saveVideoSummary('abc', {
      videoId: 'vid1',
      transcript: 'T',
      summary: 'S',
      model: 'gemini-helium',
    })

    const update = mockBatchUpdate.mock.calls[0][1]
    expect(update.shortSummary).toBe('DELETE_SENTINEL')
    expect(update).not.toHaveProperty('title')
  })

  it('records the model that produced the transcript', async () => {
    await saveVideoSummary('abc', { ...data, model: 'gemini-helium' })

    expect(mockBatchSet.mock.calls[0][1]).toMatchObject({ model: 'gemini-helium' })
  })

  it('fails as a whole on a deleted bookmark', async () => {
    const notFound = Object.assign(new Error('NOT_FOUND'), { code: 5 })
    mockBatchCommit.mockRejectedValue(notFound)

    await expect(saveVideoSummary('abc', data)).rejects.toBe(notFound)
  })
})

describe('setVideoSummaryState', () => {
  it('stamps the state with updatedAt', async () => {
    mockUpdate.mockResolvedValue(undefined)

    await setVideoSummaryState('abc', { status: 'failed', code: 'video_too_long' })

    expect(mockCollection).toHaveBeenCalledWith('bookmarks')
    expect(mockDoc).toHaveBeenCalledWith('abc')
    expect(mockUpdate).toHaveBeenCalledWith({
      videoSummaryState: { status: 'failed', code: 'video_too_long', updatedAt: expect.anything() },
    })
  })

  it('resolves when the bookmark was deleted meanwhile', async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error('NOT_FOUND'), { code: 5 }))

    await expect(setVideoSummaryState('abc', { status: 'running' })).resolves.toBeUndefined()
  })

  it('rejects on any other failure', async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error('unavailable'), { code: 14 }))

    await expect(setVideoSummaryState('abc', { status: 'running' })).rejects.toThrow('unavailable')
  })
})

describe('videoSummaryState on bookmarks', () => {
  const base = { url: 'https://example.com', title: 'T', createdAt: { toDate: () => fixedDate } }
  const read = async (videoSummaryState: unknown) => {
    const doc = { ...base, videoSummaryState }
    mockDocGet.mockResolvedValue({ exists: true, id: 'abc', data: () => doc })
    return getBookmark('abc')
  }
  const updatedAt = { toDate: () => fixedDate }

  it('returns a valid state with an ISO updatedAt', async () => {
    expect(
      (await read({ status: 'failed', code: 'video_live', updatedAt }))?.videoSummaryState
    ).toEqual({
      status: 'failed',
      code: 'video_live',
      updatedAt: '2024-01-01T00:00:00.000Z',
    })
    expect((await read({ status: 'running', updatedAt }))?.videoSummaryState).toEqual({
      status: 'running',
      updatedAt: '2024-01-01T00:00:00.000Z',
    })
  })

  it.each([
    ['unknown status', { status: 'done', updatedAt }],
    ['unknown code', { status: 'failed', code: 'nope', updatedAt }],
    ['missing updatedAt', { status: 'running' }],
    ['non-timestamp updatedAt', { status: 'running', updatedAt: 'yesterday' }],
    ['not an object', 'running'],
  ])('drops a malformed state (%s) but still returns the bookmark', async (_name, state) => {
    const bookmark = await read(state)

    expect(bookmark?.id).toBe('abc')
    expect(bookmark).not.toHaveProperty('videoSummaryState')
  })

  it('listBookmarks never reads transcripts', async () => {
    mockGet.mockResolvedValue({ docs: [{ id: 'abc', data: () => ({ ...base }) }] })

    await listBookmarks()

    expect(mockCollection).not.toHaveBeenCalledWith('transcripts')
  })
})

describe('takeSummarySlot', () => {
  const now = new Date('2024-06-01T12:00:00.000Z').getTime()
  const minutesAgo = (minutes: number) => ({ toMillis: () => now - minutes * 60_000 })
  const budget = { limit: 10, windowMs: 3_600_000 }
  const snapshot = (data: unknown) => ({ exists: data !== undefined, data: () => data })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    return () => vi.useRealTimers()
  })

  it('takes a slot and records the start', async () => {
    mockTxGet.mockResolvedValue(snapshot(undefined))

    expect(await takeSummarySlot(budget)).toEqual({ ok: true })

    expect(mockTxSet).toHaveBeenCalledTimes(1)
    const stored = mockTxSet.mock.calls[0][1] as { startedAt: unknown[] }
    expect(stored.startedAt).toHaveLength(1)
  })

  it('drops starts older than the window', async () => {
    mockTxGet.mockResolvedValue(
      snapshot({ startedAt: Array.from({ length: 10 }, () => minutesAgo(61)) })
    )

    expect(await takeSummarySlot(budget)).toEqual({ ok: true })

    const stored = mockTxSet.mock.calls[0][1] as { startedAt: unknown[] }
    expect(stored.startedAt).toHaveLength(1)
  })

  it('refuses the 11th start in an hour with the wait until the oldest expires', async () => {
    mockTxGet.mockResolvedValue(
      snapshot({
        startedAt: [minutesAgo(50), ...Array.from({ length: 9 }, () => minutesAgo(5))],
      })
    )

    expect(await takeSummarySlot(budget)).toEqual({ ok: false, retryAfterSeconds: 600 })
    expect(mockTxSet).not.toHaveBeenCalled()
  })

  it('treats a missing or malformed startedAt as empty', async () => {
    mockTxGet.mockResolvedValue(snapshot({ startedAt: 'nope' }))
    expect(await takeSummarySlot(budget)).toEqual({ ok: true })

    mockTxGet.mockResolvedValue(snapshot({}))
    expect(await takeSummarySlot(budget)).toEqual({ ok: true })

    mockTxGet.mockResolvedValue(snapshot({ startedAt: [null, 5, minutesAgo(1)] }))
    await takeSummarySlot(budget)
    const stored = mockTxSet.mock.calls[2][1] as { startedAt: unknown[] }
    expect(stored.startedAt).toHaveLength(2)
  })
})

describe('storeSummaryTranslation', () => {
  const docSnapshot = (data: Record<string, unknown> | undefined) => ({
    exists: data !== undefined,
    data: () => data,
  })

  it('stores the translation when the summary is still the translated one', async () => {
    mockTxGet.mockResolvedValue(docSnapshot({ summary: 'S' }))

    expect(await storeSummaryTranslation('abc', 'S', 'J')).toBe(true)
    expect(mockTxUpdate).toHaveBeenCalledWith(expect.objectContaining({ path: 'bookmarks/abc' }), {
      summaryTranslation: 'J',
    })
  })

  it('does not store against a newer summary', async () => {
    mockTxGet.mockResolvedValue(docSnapshot({ summary: 'newer' }))

    expect(await storeSummaryTranslation('abc', 'S', 'J')).toBe(false)
    expect(mockTxUpdate).not.toHaveBeenCalled()
  })

  it('does not write to a deleted bookmark', async () => {
    mockTxGet.mockResolvedValue(docSnapshot(undefined))

    expect(await storeSummaryTranslation('abc', 'S', 'J')).toBe(false)
    expect(mockTxUpdate).not.toHaveBeenCalled()
    expect(mockTxSet).not.toHaveBeenCalled()
  })

  it('reads a stored translation back', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'abc',
      data: () => ({
        url: 'https://example.com',
        title: 'T',
        summary: 'S',
        summaryTranslation: 'J',
        createdAt: { toDate: () => fixedDate },
      }),
    })

    expect(await getBookmark('abc')).toMatchObject({ summary: 'S', summaryTranslation: 'J' })
  })
})

describe('audio pointers', () => {
  const createdAt = new Date('2026-12-19T00:00:00.000Z')
  const valid = {
    path: 'audio/abc/en-h1.mp3',
    sourceHash: 'h1',
    durationSec: 236.7,
    createdAt: { toDate: () => createdAt },
  }

  function withAudio(audio: unknown) {
    mockDocGet.mockResolvedValue({
      exists: true,
      id: 'abc',
      data: () => ({
        url: 'https://example.com',
        title: 'Example',
        createdAt: { toDate: () => fixedDate },
        audio,
      }),
    })
  }

  it('reads a stored audio pointer per language', async () => {
    withAudio({ en: valid })

    expect((await getBookmark('abc'))?.audio).toEqual({
      en: {
        path: 'audio/abc/en-h1.mp3',
        sourceHash: 'h1',
        durationSec: 236.7,
        createdAt: '2026-12-19T00:00:00.000Z',
      },
    })
  })

  it('drops malformed entries and unknown languages', async () => {
    withAudio({
      en: { ...valid, durationSec: 'long' },
      ja: { ...valid, path: 42 },
      fr: valid,
    })

    expect(await getBookmark('abc')).not.toHaveProperty('audio')
  })

  it('keeps the valid language when the other is malformed', async () => {
    withAudio({ en: { ...valid, createdAt: 'yesterday' }, ja: valid })

    expect(Object.keys((await getBookmark('abc'))?.audio ?? {})).toEqual(['ja'])
  })
})
