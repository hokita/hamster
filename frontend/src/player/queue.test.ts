import { describe, expect, it } from 'vitest'
import type { Bookmark } from '../api'
import { buildUnreadQueue, sourceRevision, toQueueItem } from './queue'

function bookmark(id: string, fields: Partial<Bookmark> = {}): Bookmark {
  return {
    id,
    url: `https://${id}.example.com/post`,
    title: `Title ${id}`,
    summary: `Summary of ${id}.`,
    isRead: false,
    createdAt: '2026-12-19T00:00:00.000Z',
    ...fields,
  }
}

function summarized(id: string, summary: string, fields: Partial<Bookmark> = {}) {
  return { ...bookmark(id, fields), summary }
}

describe('buildUnreadQueue', () => {
  it('keeps unread bookmarks with a summary in list order', () => {
    const { items, start } = buildUnreadQueue([
      bookmark('a'),
      bookmark('b', { isRead: true }),
      bookmark('c', { summary: undefined }),
      bookmark('d', { summary: 'SQLite の WAL モードを本番で使った記録です。' }),
    ])
    expect(items).toEqual([
      {
        id: 'a',
        title: 'Title a',
        host: 'a.example.com',
        lang: 'en',
        rev: sourceRevision('Summary of a.'),
      },
      {
        id: 'd',
        title: 'Title d',
        host: 'd.example.com',
        lang: 'ja',
        rev: sourceRevision('SQLite の WAL モードを本番で使った記録です。'),
      },
    ])
    expect(start).toBe(0)
  })

  it('starts at the chosen row', () => {
    const { items, start } = buildUnreadQueue([bookmark('a'), bookmark('b'), bookmark('c')], 'b')
    expect(items.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(start).toBe(1)
  })

  it('includes a chosen row that is already read', () => {
    const { items, start } = buildUnreadQueue(
      [bookmark('a'), bookmark('b', { isRead: true }), bookmark('c')],
      'b'
    )
    expect(items.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(start).toBe(1)
  })

  it('falls back to the url when the host cannot be read', () => {
    const { items } = buildUnreadQueue([bookmark('a', { url: 'not a url' })])
    expect(items[0].host).toBe('not a url')
  })
})

describe('queue item revisions', () => {
  it('changes when the summary is regenerated and stays put otherwise', () => {
    const before = toQueueItem(summarized('a', 'The first version.'), 'en')
    const same = toQueueItem(summarized('a', 'The first version.'), 'en')
    const after = toQueueItem(summarized('a', 'The regenerated version.'), 'en')
    expect(same.rev).toBe(before.rev)
    expect(after.rev).not.toBe(before.rev)
  })

  it('follows the stored translation when reading an English summary in Japanese', () => {
    const b = summarized('a', 'An English summary.', { summaryTranslation: '日本語の要約。' })
    const ja = toQueueItem(b, 'ja')
    expect(ja.lang).toBe('ja')
    expect(ja.rev).toBe(sourceRevision('日本語の要約。'))
    expect(toQueueItem({ ...b, summaryTranslation: '新しい翻訳。' }, 'ja').rev).not.toBe(ja.rev)
  })

  it('is a short stable hash', () => {
    expect(sourceRevision('abc')).toBe(sourceRevision('abc'))
    expect(sourceRevision('abc')).toMatch(/^[0-9a-f]{8}$/)
  })
})
