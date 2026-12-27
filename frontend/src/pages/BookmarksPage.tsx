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
import UsageChip from '../components/UsageChip'
import UsageBanner from '../components/UsageBanner'
import ErrorBanner from '../components/ErrorBanner'
import { listHeading, type ReadFilter } from '../listHeading'

function withoutDeleted(list: Bookmark[], deleted: ReadonlySet<string>): Bookmark[] {
  return deleted.size > 0 ? list.filter((bookmark) => !deleted.has(bookmark.id)) : list
}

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
  isRead: boolean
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
    if (answeredAfterWrite || entry.isRead === bookmark.isRead) pending.delete(bookmark.id)
  }
  if (pending.size === 0) return list
  return list.map((bookmark) => {
    const entry = pending.get(bookmark.id)
    return entry === undefined ? bookmark : { ...bookmark, isRead: entry.isRead }
  })
}

function reconcile(
  list: Bookmark[],
  deleted: ReadonlySet<string>,
  pendingReads: Map<string, PendingRead>,
  issuedFetchId: number
): Bookmark[] {
  return withPendingReadStates(withoutDeleted(list, deleted), pendingReads, issuedFetchId)
}

export default function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
  const [summarizingIds, setSummarizingIds] = useState<ReadonlySet<string>>(new Set())
  const [filter, setFilter] = useState<ReadFilter>('all')
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(new Set())
  const [readPendingIds, setReadPendingIds] = useState<ReadonlySet<string>>(new Set())
  const requestId = useRef(0)
  const fetchId = useRef(0)
  const appliedFetchId = useRef(0)
  const deletedIds = useRef<Set<string>>(new Set())
  const pendingReadStates = useRef<Map<string, PendingRead>>(new Map())
  const player = useOptionalPlayer()
  const { enabled: audioEnabled } = useUsage()
  const latestBookmarks = useRef<Bookmark[]>([])
  const latestToggleRead = useRef<(id: string, isRead: boolean) => Promise<void>>(async () => {})

  const refresh = useCallback(async (options?: { background?: boolean }) => {
    const id = options?.background ? null : ++requestId.current
    const fid = ++fetchId.current
    try {
      const result = await api.listBookmarks()
      if (fid > appliedFetchId.current) {
        appliedFetchId.current = fid
        setBookmarks(reconcile(result, deletedIds.current, pendingReadStates.current, fid))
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
          setBookmarks(reconcile(result, deletedIds.current, pendingReadStates.current, fid))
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

  async function handleDelete(id: string) {
    const requestNo = ++requestId.current
    setDeletingIds((previous) => new Set(previous).add(id))
    try {
      await api.deleteBookmark(id)
      deletedIds.current.add(id)
      setBookmarks((previous) => previous.filter((bookmark) => bookmark.id !== id))
      if (requestNo === requestId.current) setError(null)
    } catch {
      requestId.current++
      setError('Failed to delete bookmark.')
    } finally {
      setDeletingIds((previous) => {
        const next = new Set(previous)
        next.delete(id)
        return next
      })
    }
  }

  async function handleToggleRead(id: string, isRead: boolean) {
    const requestNo = ++requestId.current
    pendingReadStates.current.set(id, { isRead, settledAtFetchId: null })
    setReadPendingIds((previous) => new Set(previous).add(id))
    setBookmarks((previous) =>
      previous.map((bookmark) => (bookmark.id === id ? { ...bookmark, isRead } : bookmark))
    )
    try {
      await api.setReadState(id, isRead)
      const entry = pendingReadStates.current.get(id)
      if (entry?.isRead === isRead) entry.settledAtFetchId = fetchId.current
      if (requestNo === requestId.current) setError(null)
    } catch {
      if (pendingReadStates.current.get(id)?.isRead !== isRead) return
      pendingReadStates.current.delete(id)
      setBookmarks((previous) =>
        previous.map((bookmark) =>
          bookmark.id === id ? { ...bookmark, isRead: !isRead } : bookmark
        )
      )
      requestId.current++
      setError(isRead ? 'Failed to mark as read.' : 'Failed to mark as unread.')
    } finally {
      setReadPendingIds((previous) => {
        const next = new Set(previous)
        next.delete(id)
        return next
      })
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
    latestToggleRead.current = handleToggleRead
  })

  const onItemEnded = player?.onItemEnded
  useEffect(() => {
    if (!onItemEnded) return
    return onItemEnded((id) => {
      const ended = latestBookmarks.current.find((bookmark) => bookmark.id === id)
      if (!ended) return false
      if (!ended.isRead) void latestToggleRead.current(id, true)
      return true
    })
  }, [onItemEnded])

  function playFrom(startId?: string) {
    if (!player) return
    const { items: queue, start } = buildUnreadQueue(items, startId)
    if (queue.length > 0) player.playQueue(queue, start)
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center justify-between px-4 pt-6 pb-4 border-b border-gray-200">
        <h1 className="text-2xl font-bold">
          {listHeading(hasLoadedOnce && !isLoading ? visible.length : null, filter)}
        </h1>
        <div className="flex items-center gap-3">
          <UsageChip />
          <button
            onClick={() => signOut(auth)}
            className="flex items-center gap-1.5 rounded-md text-sm text-gray-500 hover:text-gray-700 cursor-pointer"
          >
            <FontAwesomeIcon icon={faRightFromBracket} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
      <UsageBanner />
      {error && (
        <ErrorBanner
          message={error}
          onRetry={error === LOAD_ERROR ? retryLoad : undefined}
          className="mx-4 mt-4"
        />
      )}
      <BookmarkForm onAdd={handleAdd} />
      <div className="flex items-center gap-2 px-4 pb-1">
        <div role="group" aria-label="Filter bookmarks by read state" className="flex gap-1">
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={`rounded-full border px-3 py-1 text-sm cursor-pointer ${
                filter === value
                  ? 'border-gray-900 text-gray-900'
                  : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => playFrom()}
            className="ml-auto inline-flex items-center gap-2 rounded-md border border-gray-300 px-3 py-1 text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <FontAwesomeIcon icon={faPlay} size="xs" aria-hidden="true" />
            Play unread ({unreadCount})
          </button>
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
            onDelete={handleDelete}
            deletingIds={deletingIds}
            onToggleRead={handleToggleRead}
            readPendingIds={readPendingIds}
            onPlay={canListen ? (id) => playFrom(id) : undefined}
            emptyMessage={items.length > 0 ? EMPTY_MESSAGES[filter] : undefined}
          />
        )
      )}
    </div>
  )
}
