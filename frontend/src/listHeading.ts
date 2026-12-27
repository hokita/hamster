export type ReadFilter = 'all' | 'unread' | 'read'

const NOUNS: Record<ReadFilter, (count: number) => string> = {
  all: (count) => (count === 1 ? 'bookmark' : 'bookmarks'),
  unread: () => 'to read',
  read: () => 'read',
}

export function listHeading(count: number | null, filter: ReadFilter): string {
  if (count === null) return 'Bookmarks'
  return `${count} ${NOUNS[filter](count)}`
}
