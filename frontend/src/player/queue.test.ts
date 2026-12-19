import { describe, expect, it } from 'vitest'
import type { Bookmark } from '../api'
import { buildUnreadQueue } from './queue'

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

describe('buildUnreadQueue', () => {
  it('keeps unread bookmarks with a summary in list order', () => {
    const { items, start } = buildUnreadQueue([
      bookmark('a'),
      bookmark('b', { isRead: true }),
      bookmark('c', { summary: undefined }),
      bookmark('d', { summary: 'SQLite の WAL モードを本番で使った記録です。' }),
    ])
    expect(items).toEqual([
      { id: 'a', title: 'Title a', host: 'a.example.com', lang: 'en' },
      { id: 'd', title: 'Title d', host: 'd.example.com', lang: 'ja' },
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
