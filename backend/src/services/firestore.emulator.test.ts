import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { clearFirestore, ensureApp, requireEmulators } from '../testing/emulator'
import {
  createBookmark,
  deleteBookmark,
  getBookmark,
  getTranscript,
  listAllLabels,
  listBookmarks,
  saveVideoSummary,
  setReadState,
  setVideoSummaryState,
  storeAudioMeta,
  storeSummaryTranslation,
  takeSummarySlot,
  updateLabels,
  updateSummary,
} from './firestore'
import { sourceHash } from './speechSource'

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

async function rawBookmark(id: string) {
  const snap = await getFirestore().collection('bookmarks').doc(id).get()
  return snap.data()
}

beforeAll(() => {
  requireEmulators()
  ensureApp()
})

beforeEach(async () => {
  await clearFirestore()
})

describe('createBookmark', () => {
  it('stores createdAt as a Timestamp and returns it as an ISO string', async () => {
    const created = await createBookmark('https://example.com/a', 'A', null)

    expect(created.createdAt).toMatch(ISO_UTC)
    expect(created.isRead).toBe(false)
    expect(created).not.toHaveProperty('faviconUrl')
    const raw = await rawBookmark(created.id)
    expect(raw?.createdAt).toBeInstanceOf(Timestamp)
    expect((raw?.createdAt as Timestamp).toDate().toISOString()).toBe(created.createdAt)
    expect(raw).not.toHaveProperty('faviconUrl')
  })
})

describe('getBookmark', () => {
  it('returns null for a missing id', async () => {
    expect(await getBookmark('missing')).toBeNull()
  })

  it('reads back exactly what createBookmark returned', async () => {
    const created = await createBookmark('https://example.com/b', 'B', 'https://example.com/f.ico')

    expect(await getBookmark(created.id)).toEqual(created)
  })
})

describe('updateSummary', () => {
  it('deletes shortSummary and labels when no shortSummary is given', async () => {
    const { id } = await createBookmark('https://example.com/c', 'C')
    await getFirestore()
      .collection('bookmarks')
      .doc(id)
      .update({ shortSummary: 'old', labels: ['x'] })

    await updateSummary(id, 'new summary')

    const raw = await rawBookmark(id)
    expect(raw?.summary).toBe('new summary')
    expect(raw).not.toHaveProperty('shortSummary')
    expect(raw).not.toHaveProperty('labels')
  })
})

describe('setReadState', () => {
  it('returns true and stores the flag for an existing bookmark', async () => {
    const { id } = await createBookmark('https://example.com/d', 'D')

    expect(await setReadState(id, true)).toBe(true)
    expect((await rawBookmark(id))?.isRead).toBe(true)
  })

  it('returns false for a missing bookmark instead of throwing', async () => {
    expect(await setReadState('missing', true)).toBe(false)
  })
})

describe('setVideoSummaryState', () => {
  it('resolves without creating a document for a missing bookmark', async () => {
    await setVideoSummaryState('missing', { status: 'running' })

    expect(await rawBookmark('missing')).toBeUndefined()
  })

  it('stores updatedAt as a Timestamp and reads it back as an ISO string', async () => {
    const { id } = await createBookmark('https://example.com/e', 'E')

    await setVideoSummaryState(id, { status: 'failed', code: 'video_live' })

    const raw = await rawBookmark(id)
    expect(raw?.videoSummaryState.updatedAt).toBeInstanceOf(Timestamp)
    const bookmark = await getBookmark(id)
    expect(bookmark?.videoSummaryState).toEqual({
      status: 'failed',
      code: 'video_live',
      updatedAt: expect.stringMatching(ISO_UTC),
    })
  })
})

describe('listAllLabels', () => {
  it('collects labels across bookmarks, sorted and deduplicated', async () => {
    const first = await createBookmark('https://example.com/f', 'F')
    const second = await createBookmark('https://example.com/g', 'G')
    await createBookmark('https://example.com/h', 'H')
    await updateLabels(first.id, ['b', 'a'])
    await updateLabels(second.id, ['c', 'a'])

    expect(await listAllLabels()).toEqual(['a', 'b', 'c'])
  })
})

describe('deleteBookmark', () => {
  it('removes the bookmark and its transcript', async () => {
    const { id } = await createBookmark('https://example.com/i', 'I')
    await saveVideoSummary(id, {
      videoId: 'v',
      transcript: 't',
      summary: 's',
      model: 'gemini-helium',
    })

    await deleteBookmark(id)

    expect(await getBookmark(id)).toBeNull()
    expect(await getTranscript(id)).toBeNull()
  })
})

describe('saveVideoSummary', () => {
  it('writes the transcript and clears labels, shortSummary and videoSummaryState', async () => {
    const { id } = await createBookmark('https://example.com/j', 'J')
    await updateLabels(id, ['x'])
    await setVideoSummaryState(id, { status: 'running' })
    await getFirestore().collection('bookmarks').doc(id).update({ shortSummary: 'old' })

    await saveVideoSummary(id, {
      videoId: 'vid',
      transcript: 'the transcript',
      summary: 'video summary',
      model: 'gemini-helium',
      title: 'New title',
    })

    expect(await getTranscript(id)).toBe('the transcript')
    const raw = await rawBookmark(id)
    expect(raw?.summary).toBe('video summary')
    expect(raw?.title).toBe('New title')
    expect(raw).not.toHaveProperty('labels')
    expect(raw).not.toHaveProperty('shortSummary')
    expect(raw).not.toHaveProperty('videoSummaryState')
  })

  it('leaves getTranscript null for a bookmark without one', async () => {
    expect(await getTranscript('missing')).toBeNull()
  })
})

describe('listBookmarks', () => {
  it('orders by createdAt descending and skips malformed documents', async () => {
    const bookmarks = getFirestore().collection('bookmarks')
    await bookmarks.doc('older').set({
      url: 'https://example.com/old',
      title: 'Old',
      isRead: false,
      createdAt: Timestamp.fromMillis(1000),
    })
    await bookmarks.doc('newer').set({
      url: 'https://example.com/new',
      title: 'New',
      isRead: false,
      createdAt: Timestamp.fromMillis(2000),
    })
    await bookmarks.doc('broken').set({
      url: 'https://example.com/broken',
      isRead: false,
      createdAt: Timestamp.fromMillis(3000),
    })

    const result = await listBookmarks()

    expect(result.map((bookmark) => bookmark.id)).toEqual(['newer', 'older'])
    expect(result[0].createdAt).toBe('1970-01-01T00:00:02.000Z')
  })
})

describe('takeSummarySlot', () => {
  it('allows up to the limit, then reports when the oldest slot frees up', async () => {
    const options = { limit: 2, windowMs: 60_000 }

    expect(await takeSummarySlot(options)).toEqual({ ok: true })
    expect(await takeSummarySlot(options)).toEqual({ ok: true })
    const third = await takeSummarySlot(options)

    expect(third.ok).toBe(false)
    if (third.ok) return
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1)
    expect(third.retryAfterSeconds).toBeLessThanOrEqual(60)
    const usage = await getFirestore().collection('usage').doc('mcpSummaries').get()
    expect(usage.data()?.startedAt).toEqual([expect.any(Timestamp), expect.any(Timestamp)])
  })
})

describe('storeSummaryTranslation', () => {
  it('stores the translation for the current summary', async () => {
    const { id } = await createBookmark('https://example.com/t1', 'T1')
    await updateSummary(id, 'S')

    expect(await storeSummaryTranslation(id, 'S', 'J')).toBe(true)
    expect((await getBookmark(id))?.summaryTranslation).toBe('J')
  })

  it('does not store against a newer summary', async () => {
    const { id } = await createBookmark('https://example.com/t2', 'T2')
    await updateSummary(id, 'new')

    expect(await storeSummaryTranslation(id, 'old', 'J')).toBe(false)
    expect(await rawBookmark(id)).not.toHaveProperty('summaryTranslation')
  })

  it('does not recreate a deleted bookmark', async () => {
    const { id } = await createBookmark('https://example.com/t3', 'T3')
    await updateSummary(id, 'S')
    await deleteBookmark(id)

    expect(await storeSummaryTranslation(id, 'S', 'J')).toBe(false)
    expect(await rawBookmark(id)).toBeUndefined()
  })

  it('is cleared by updateSummary', async () => {
    const { id } = await createBookmark('https://example.com/t4', 'T4')
    await updateSummary(id, 'S')
    await storeSummaryTranslation(id, 'S', 'J')

    await updateSummary(id, 'S2')

    expect(await rawBookmark(id)).not.toHaveProperty('summaryTranslation')
  })

  it('is cleared by saveVideoSummary', async () => {
    const { id } = await createBookmark('https://example.com/t5', 'T5')
    await updateSummary(id, 'S')
    await storeSummaryTranslation(id, 'S', 'J')

    await saveVideoSummary(id, {
      videoId: 'v',
      transcript: 't',
      summary: 'S2',
      model: 'gemini-helium',
    })

    expect(await rawBookmark(id)).not.toHaveProperty('summaryTranslation')
  })
})

describe('storeAudioMeta', () => {
  function meta(source: string, lang: 'en' | 'ja' = 'en') {
    return {
      path: `audio/x/${lang}-${sourceHash(source)}.mp3`,
      sourceHash: sourceHash(source),
      durationSec: 12.5,
      createdAt: '2026-12-19T00:00:00.000Z',
    }
  }

  it('stores the pointer when the source is still current', async () => {
    const { id } = await createBookmark('https://example.com/a1', 'A1')
    await updateSummary(id, 'An English summary.')

    expect(await storeAudioMeta(id, 'en', meta('An English summary.'))).toBe(true)

    const stored = (await getBookmark(id))?.audio?.en
    expect(stored).toEqual(meta('An English summary.'))
    expect((await rawBookmark(id))?.audio?.en?.createdAt).toBeInstanceOf(Timestamp)
  })

  it('stores the Japanese pointer against the stored translation', async () => {
    const { id } = await createBookmark('https://example.com/a2', 'A2')
    await updateSummary(id, 'An English summary.')
    await storeSummaryTranslation(id, 'An English summary.', '日本語の要約です。')

    expect(await storeAudioMeta(id, 'ja', meta('日本語の要約です。', 'ja'))).toBe(true)
    expect(await storeAudioMeta(id, 'en', meta('An English summary.'))).toBe(true)

    expect(Object.keys((await getBookmark(id))?.audio ?? {}).sort()).toEqual(['en', 'ja'])
  })

  it('returns false when the summary changed', async () => {
    const { id } = await createBookmark('https://example.com/a3', 'A3')
    await updateSummary(id, 'A newer summary.')

    expect(await storeAudioMeta(id, 'en', meta('An older summary.'))).toBe(false)
    expect(await rawBookmark(id)).not.toHaveProperty('audio')
  })

  it('returns false for a deleted bookmark and does not recreate it', async () => {
    const { id } = await createBookmark('https://example.com/a4', 'A4')
    await updateSummary(id, 'S.')
    await deleteBookmark(id)

    expect(await storeAudioMeta(id, 'en', meta('S.'))).toBe(false)
    expect(await rawBookmark(id)).toBeUndefined()
  })

  it('is cleared by updateSummary and saveVideoSummary', async () => {
    const { id } = await createBookmark('https://example.com/a5', 'A5')
    await updateSummary(id, 'S.')
    await storeAudioMeta(id, 'en', meta('S.'))
    await updateSummary(id, 'S2.')
    expect(await rawBookmark(id)).not.toHaveProperty('audio')

    await storeAudioMeta(id, 'en', meta('S2.'))
    await saveVideoSummary(id, {
      videoId: 'v',
      transcript: 't',
      summary: 'S3.',
      model: 'gemini-helium',
    })
    expect(await rawBookmark(id)).not.toHaveProperty('audio')
  })
})
