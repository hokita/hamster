import { useEffect, useState, useCallback, useRef } from 'react'
import { signOut } from 'firebase/auth'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlay, faRightFromBracket, faSpinner } from '@fortawesome/free-solid-svg-icons'
import { auth } from '../firebase'
import { api } from '../api'
import type { Bookmark } from '../api'
import BookmarkForm from '../components/BookmarkForm'
import BookmarkList from '../components/BookmarkList'
import { useOptionalPlayer } from '../player/usePlayer'
import { buildUnreadQueue } from '../player/queue'
import { useUsage } from '../usage/useUsage'
import UsageMeter from '../components/UsageMeter'
import ErrorBanner from '../components/ErrorBanner'
import { listHeading, type ReadFilter } from '../listHeading'
import Button from '../components/Button'
import SegmentedControl from '../components/SegmentedControl'

const FILTERS: { value: ReadFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
]

function matchesFilter(bookmark: Bookmark, filter: ReadFilter): boolean {
  if (filter === 'all') return true
  return bookmark.isRead === (filter === 'read')
}

const LOAD_ERROR = "Couldn't load your bookmarks. Check your connection, then retry."

const EMPTY_MESSAGES: Record<ReadFilter, string | undefined> = {
  all: undefined,
  unread: 'Nothing unread.',
  read: 'Nothing read yet.',
}

interface PendingRead {
  settledAtFetchId: number | null
}

function withPendingReadStates(
  list: Bookmark[],
  pending: Map<string, PendingRead>,
  issuedFetchId: number
): Bookmark[] {
  if (pending.size === 0) return list
  for (const bookmark of list) {
    const entry = pending.get(bookmark.id)
    if (!entry) continue
    const answeredAfterWrite =
      entry.settledAtFetchId !== null && issuedFetchId > entry.settledAtFetchId
    if (answeredAfterWrite || bookmark.isRead) pending.delete(bookmark.id)
  }
  if (pending.size === 0) return list
  return list.map((bookmark) => {
    return pending.has(bookmark.id) ? { ...bookmark, isRead: true } : bookmark
  })
}

interface BookmarksPageProps {
  inColumn?: boolean
  changeCount?: number
  addIsPrimary?: boolean
}

export default function BookmarksPage({
  inColumn = false,
  changeCount = 0,
  addIsPrimary = true,
}: BookmarksPageProps) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [summarizingIds, setSummarizingIds] = useState<ReadonlySet<string>>(new Set())
  const [filter, setFilter] = useState<ReadFilter>('all')
  const requestId = useRef(0)
  const fetchId = useRef(0)
  const appliedFetchId = useRef(0)
  const pendingReadStates = useRef<Map<string, PendingRead>>(new Map())
  const player = useOptionalPlayer()
  const { enabled: audioEnabled } = useUsage()
  const latestBookmarks = useRef<Bookmark[]>([])
  const latestMarkRead = useRef<(id: string) => Promise<void>>(async () => {})

  const refresh = useCallback(async (options?: { background?: boolean }) => {
    const id = options?.background ? null : ++requestId.current
    const fid = ++fetchId.current
    try {
      const result = await api.listBookmarks()
      if (fid > appliedFetchId.current) {
        appliedFetchId.current = fid
        setBookmarks(withPendingReadStates(result, pendingReadStates.current, fid))
        setHasLoadedOnce(true)
      }
      if (id !== null && id === requestId.current) setError(null)
    } catch {
      if (id !== null && id === requestId.current) setError(LOAD_ERROR)
    } finally {
      if (fid === fetchId.current) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const id = ++requestId.current
    const fid = ++fetchId.current
    let cancelled = false
    api
      .listBookmarks()
      .then((result) => {
        if (cancelled) return
        if (fid === fetchId.current) {
          setBookmarks(withPendingReadStates(result, pendingReadStates.current, fid))
          setHasLoadedOnce(true)
        }
        if (id === requestId.current) setError(null)
      })
      .catch(() => {
        if (cancelled || id !== requestId.current) return
        setError(LOAD_ERROR)
      })
      .finally(() => {
        if (cancelled || fid !== fetchId.current) return
        setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (changeCount > 0) void refresh({ background: true })
  }, [changeCount, refresh])

  function retryLoad() {
    setError(null)
    setIsLoading(true)
    void refresh()
  }

  async function handleAdd(bookmark: { url: string }) {
    let created
    try {
      created = await api.createBookmark(bookmark)
      await refresh()
    } catch {
      requestId.current++
      setError('Failed to add bookmark.')
      throw new Error('Failed to add bookmark.')
    }
    void generateSummaryFor(created.id)
  }

  async function markRead(id: string) {
    const requestNo = ++requestId.current
    pendingReadStates.current.set(id, { settledAtFetchId: null })
    setBookmarks((previous) =>
      previous.map((bookmark) => (bookmark.id === id ? { ...bookmark, isRead: true } : bookmark))
    )
    try {
      await api.setReadState(id, true)
      const entry = pendingReadStates.current.get(id)
      if (entry) entry.settledAtFetchId = fetchId.current
      if (requestNo === requestId.current) setError(null)
    } catch {
      if (!pendingReadStates.current.delete(id)) return
      setBookmarks((previous) =>
        previous.map((bookmark) => (bookmark.id === id ? { ...bookmark, isRead: false } : bookmark))
      )
      requestId.current++
      setError('Failed to mark as read.')
    }
  }

  async function generateSummaryFor(id: string) {
    setSummarizingIds((previous) => new Set(previous).add(id))
    await api
      .generateSummary(id)
      .then(() => refresh({ background: true }))
      .catch(() => undefined)
    setSummarizingIds((previous) => {
      const next = new Set(previous)
      next.delete(id)
      return next
    })
  }

  const items = Array.isArray(bookmarks) ? bookmarks : []
  const visible = items.filter((bookmark) => matchesFilter(bookmark, filter))
  const canListen = audioEnabled && player !== null
  const unreadCount = canListen ? buildUnreadQueue(items).items.length : 0

  useEffect(() => {
    latestBookmarks.current = items
    latestMarkRead.current = markRead
  })

  const onItemEnded = player?.onItemEnded
  useEffect(() => {
    if (!onItemEnded) return
    return onItemEnded((id) => {
      const ended = latestBookmarks.current.find((bookmark) => bookmark.id === id)
      if (!ended) return false
      if (!ended.isRead) void latestMarkRead.current(id)
      return true
    })
  }, [onItemEnded])

  function playFrom(startId?: string) {
    if (!player) return
    const { items: queue, start } = buildUnreadQueue(items, startId)
    if (queue.length > 0) player.playQueue(queue, start)
  }

  return (
    <div className={inColumn ? '@container' : '@container max-w-2xl mx-auto'}>
      <div className="flex items-center justify-between px-4 pt-6 pb-4 border-b border-gray-200">
        <h1 className="text-2xl font-bold">
          {listHeading(hasLoadedOnce && !isLoading ? visible.length : null, filter)}
        </h1>
        <div className="flex items-center gap-3">
          <UsageMeter />
          <Button size="sm" onClick={() => signOut(auth)}>
            <FontAwesomeIcon icon={faRightFromBracket} aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </div>
      {error && (
        <ErrorBanner
          message={error}
          onRetry={error === LOAD_ERROR ? retryLoad : undefined}
          className="mx-4 mt-4"
        />
      )}
      <BookmarkForm onAdd={handleAdd} isPrimary={addIsPrimary} />
      <div className="flex items-center gap-2 px-4 pb-1">
        <SegmentedControl
          label="Filter bookmarks by read state"
          options={FILTERS}
          value={filter}
          onChange={setFilter}
        />
        {unreadCount > 0 && (
          <Button size="md" className="ml-auto" onClick={() => playFrom()}>
            <FontAwesomeIcon icon={faPlay} size="xs" aria-hidden="true" />
            Play unread ({unreadCount})
          </Button>
        )}
      </div>
      {isLoading ? (
        <div
          role="status"
          aria-label="Loading bookmarks"
          className="flex justify-center py-10 text-gray-500"
        >
          <FontAwesomeIcon icon={faSpinner} spin size="lg" aria-hidden="true" />
        </div>
      ) : (
        !(error && !hasLoadedOnce) && (
          <BookmarkList
            bookmarks={visible}
            summarizingIds={summarizingIds}
            onPlay={canListen ? (id) => playFrom(id) : undefined}
            emptyMessage={items.length > 0 ? EMPTY_MESSAGES[filter] : undefined}
          />
        )
      )}
    </div>
  )
}
