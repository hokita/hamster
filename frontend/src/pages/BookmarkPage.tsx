import { useEffect, useRef, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowLeft, faSpinner, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import { api } from '../api'
import type { Bookmark, SpeechLang } from '../api'
import { VIDEO_RUNNING_STALE_MS, errorCode, isFreshRunning, pollAdvance } from './bookmarkSync'
import { describeEmptyState, describeRegenerateState } from './summaryState'
import { useBookmarkDelete } from './useBookmarkDelete'
import { textLanguage } from '../textLanguage'
import { describeBookmark } from '../bookmarkLabel'
import DeleteConfirmation from '../components/DeleteConfirmation'
import ArticleChat from '../components/ArticleChat'
import SummaryActions from '../components/SummaryActions'
import BookmarkHeader from '../components/BookmarkHeader'
import SummarySection from '../components/SummarySection'
import BookmarkLoadError from '../components/BookmarkLoadError'
import { loadErrorOf } from '../loadError'
import type { LoadError } from '../loadError'
import { useOptionalPlayer } from '../player/usePlayer'

const POLL_INTERVAL_MS = 2000
const MAX_POLL_ATTEMPTS = 45
const MAX_VIDEO_POLL_ATTEMPTS = 300

interface PendingRead {
  token: number
  isRead: boolean
  settledAtFetchId: number | null
}

interface BookmarkPageProps {
  inPane?: boolean
  onChanged?: () => void
}

export default function BookmarkPage({ inPane = false, onChanged }: BookmarkPageProps) {
  const { id } = useParams<{ id: string }>()
  const latestOnChanged = useRef(onChanged)
  useEffect(() => {
    latestOnChanged.current = onChanged
  })
  const notifyChanged = () => latestOnChanged.current?.()
  const deletion = useBookmarkDelete(id, notifyChanged)
  const heading = useRef<HTMLHeadingElement>(null)
  const [bookmark, setBookmark] = useState<Bookmark | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<LoadError | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generateFailed, setGenerateFailed] = useState(false)
  const [generateFailureCode, setGenerateFailureCode] = useState<string | undefined>(undefined)
  const [now, setNow] = useState(() => Date.now())
  const [isTogglingRead, setIsTogglingRead] = useState(false)
  const [readToggleFailed, setReadToggleFailed] = useState(false)
  const [japaneseShownFor, setJapaneseShownFor] = useState<string | null>(null)
  const [watchedSummary, setWatchedSummary] = useState<string | null>(null)
  const [supersededSummary, setSupersededSummary] = useState<string | null>(null)
  const pendingRead = useRef<PendingRead | null>(null)
  const readToggleToken = useRef(0)
  const bookmarkFetchId = useRef(0)
  const [loadedId, setLoadedId] = useState(id)
  if (loadedId !== id) {
    setLoadedId(id)
    setIsLoading(true)
    setBookmark(null)
    setLoadError(null)
    setGenerateFailed(false)
    setGenerateFailureCode(undefined)
    setIsGenerating(false)
    setSupersededSummary(null)
    setIsTogglingRead(false)
    setReadToggleFailed(false)
    setJapaneseShownFor(null)
    setWatchedSummary(null)
  }

  const shownBookmarkId = isLoading ? undefined : bookmark?.id
  useEffect(() => {
    if (inPane && shownBookmarkId) heading.current?.focus()
  }, [inPane, shownBookmarkId])

  const latestId = useRef(id)
  useEffect(() => {
    latestId.current = id
    pendingRead.current = null
  }, [id])

  const player = useOptionalPlayer()
  const latestBookmark = useRef<Bookmark | null>(null)
  const latestToggleRead = useRef<(isRead: boolean) => Promise<void>>(async () => {})
  useEffect(() => {
    latestBookmark.current = bookmark
    latestToggleRead.current = handleToggleRead
  })
  const onItemEnded = player?.onItemEnded
  useEffect(() => {
    if (!onItemEnded) return
    return onItemEnded((endedId) => {
      const shown = latestBookmark.current
      if (!shown || shown.id !== endedId) return false
      if (!shown.isRead) void latestToggleRead.current(true)
      return true
    })
  }, [onItemEnded])

  function adopt(result: Bookmark, issuedFetchId: number): Bookmark {
    const pending = pendingRead.current
    if (pending === null) return result
    const answeredAfterWrite =
      pending.settledAtFetchId !== null && issuedFetchId > pending.settledAtFetchId
    if (answeredAfterWrite || result.isRead === pending.isRead) {
      pendingRead.current = null
      return result
    }
    return { ...result, isRead: pending.isRead }
  }

  useEffect(() => {
    if (!id) return
    let cancelled = false
    const fid = ++bookmarkFetchId.current
    api
      .getBookmark(id)
      .then((result) => {
        if (cancelled) return
        setBookmark(adopt(result, fid))
        setNow(Date.now())
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(loadErrorOf(error))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, loadAttempt])

  function retryLoad() {
    setLoadError(null)
    setIsLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  const videoState = bookmark?.videoId ? bookmark.videoSummaryState : undefined
  const videoRunning = isFreshRunning(videoState, now)

  const runningSince = videoState?.status === 'running' ? videoState.updatedAt : undefined
  useEffect(() => {
    if (runningSince === undefined) return
    const msUntilStale = Date.parse(runningSince) + VIDEO_RUNNING_STALE_MS - Date.now()
    const timeoutId = setTimeout(() => setNow(Date.now()), Math.max(0, msUntilStale))
    return () => clearTimeout(timeoutId)
  }, [runningSince])

  useEffect(() => {
    if (!id) return
    if (!bookmark) return
    const awaitingTranslation = Boolean(
      bookmark.summary &&
      bookmark.summary === watchedSummary &&
      !bookmark.summaryTranslation &&
      textLanguage(bookmark.summary) === 'en'
    )
    if (
      bookmark.summary &&
      bookmark.summary !== supersededSummary &&
      bookmark.labels &&
      !videoRunning &&
      !awaitingTranslation
    )
      return
    if (isGenerating) return
    if (videoState && !videoRunning) return
    const maxAttempts = videoRunning ? MAX_VIDEO_POLL_ATTEMPTS : MAX_POLL_ATTEMPTS

    let cancelled = false
    let attempts = 0
    const intervalId = setInterval(() => {
      attempts += 1
      if (attempts >= maxAttempts) clearInterval(intervalId)
      const fid = ++bookmarkFetchId.current
      api
        .getBookmark(id)
        .then((result) => {
          const stale = cancelled || id !== latestId.current
          const reconciled = stale ? result : adopt(result, fid)
          const { summaryAdvanced, labelsAdvanced, anyAdvanced } = pollAdvance(
            reconciled,
            bookmark,
            supersededSummary
          )
          if (!anyAdvanced) return
          latestOnChanged.current?.()
          if (stale) return
          setBookmark(reconciled)
          if (summaryAdvanced && reconciled.summary) setWatchedSummary(reconciled.summary)
          if (summaryAdvanced || (labelsAdvanced && reconciled.labels)) {
            setGenerateFailed(false)
            setSupersededSummary(null)
          }
        })
        .catch(() => {})
    }, POLL_INTERVAL_MS)

    return () => {
      cancelled = true
      clearInterval(intervalId)
    }
  }, [id, bookmark, isGenerating, supersededSummary, videoState, videoRunning, watchedSummary])

  async function handleGenerate() {
    if (!id) return
    const requestedId = id
    const summaryBefore = bookmark?.summary
    setIsGenerating(true)
    setGenerateFailed(false)
    setGenerateFailureCode(undefined)
    setSupersededSummary(null)
    setBookmark((previous) =>
      previous?.videoSummaryState ? { ...previous, videoSummaryState: undefined } : previous
    )
    function switchedAway() {
      if (requestedId === latestId.current) return false
      notifyChanged()
      return true
    }
    try {
      const { summary, shortSummary, labels } = await api.generateSummary(requestedId)
      notifyChanged()
      if (requestedId !== latestId.current) return
      setBookmark((previous) =>
        previous
          ? { ...previous, summary, shortSummary, labels, summaryTranslation: undefined }
          : previous
      )
      setWatchedSummary(summary)
    } catch (error) {
      if (switchedAway()) return
      const code = errorCode(error)
      const fid = ++bookmarkFetchId.current
      const refreshed = await api.getBookmark(requestedId).catch(() => null)
      if (refreshed) {
        if (switchedAway()) return
        if (refreshed.summary && refreshed.summary !== summaryBefore) {
          setBookmark(adopt(refreshed, fid))
          setWatchedSummary(refreshed.summary)
          notifyChanged()
          return
        }
        if (code === 'video_summary_running') {
          setBookmark(adopt(refreshed, fid))
          return
        }
      }
      if (switchedAway()) return
      if (code === 'video_summary_running') {
        setBookmark((previous) =>
          previous
            ? {
                ...previous,
                videoSummaryState: { status: 'running', updatedAt: new Date().toISOString() },
              }
            : previous
        )
        return
      }
      setGenerateFailed(true)
      setGenerateFailureCode(code)
      if (summaryBefore) setSupersededSummary(summaryBefore)
    } finally {
      if (requestedId === latestId.current) setIsGenerating(false)
    }
  }

  async function handleToggleRead(isRead: boolean) {
    if (!id) return
    const requestedId = id
    const token = ++readToggleToken.current
    pendingRead.current = { token, isRead, settledAtFetchId: null }
    setIsTogglingRead(true)
    setReadToggleFailed(false)
    setBookmark((previous) => (previous ? { ...previous, isRead } : previous))
    try {
      await api.setReadState(requestedId, isRead)
      notifyChanged()
      if (readToggleToken.current === token && requestedId === latestId.current) {
        pendingRead.current = { token, isRead, settledAtFetchId: bookmarkFetchId.current }
        setBookmark((previous) =>
          previous && previous.id === requestedId && previous.isRead !== isRead
            ? { ...previous, isRead }
            : previous
        )
      }
    } catch {
      if (pendingRead.current?.token !== token) return
      pendingRead.current = null
      if (requestedId !== latestId.current) return
      setBookmark((previous) => (previous ? { ...previous, isRead: !isRead } : previous))
      setReadToggleFailed(true)
    } finally {
      if (readToggleToken.current === token && requestedId === latestId.current) {
        setIsTogglingRead(false)
      }
    }
  }

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading bookmark"
        className="flex justify-center py-10 text-gray-500"
      >
        <FontAwesomeIcon icon={faSpinner} spin size="lg" aria-hidden="true" />
      </div>
    )
  }

  if (!bookmark) {
    return <BookmarkLoadError error={loadError ?? 'failed'} onRetry={retryLoad} />
  }

  const storedTranslation = bookmark.summaryTranslation ?? null
  const showingTranslation =
    storedTranslation !== null && japaneseShownFor !== null && japaneseShownFor === bookmark.summary

  const summaryFacts = {
    isGenerating,
    generateFailed,
    generateFailureCode,
    videoState,
    videoRunning,
  }
  const emptyState = describeEmptyState(summaryFacts)

  const regenerateState = describeRegenerateState(summaryFacts)

  const summaryLang: SpeechLang = bookmark.summary ? textLanguage(bookmark.summary) : 'en'
  const lang: SpeechLang = showingTranslation ? 'ja' : summaryLang
  const offersLanguageSwitch = storedTranslation !== null && summaryLang === 'en'
  const offersRegenerate = Boolean(bookmark.summary) && (regenerateState?.offersButton ?? true)
  const menuItems = [
    ...(offersRegenerate
      ? [
          {
            label: isGenerating ? 'Regenerating…' : 'Regenerate',
            onSelect: () => void handleGenerate(),
            disabled: isGenerating || Boolean(regenerateState?.running),
          },
        ]
      : []),
    { label: 'Delete', onSelect: deletion.askToConfirm },
  ]

  return (
    <div className={inPane ? 'max-w-3xl px-8 pt-2 pb-10' : 'max-w-2xl mx-auto px-4 pt-6 pb-10'}>
      {!inPane && (
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
        >
          <FontAwesomeIcon icon={faArrowLeft} aria-hidden="true" />
          Back to bookmarks
        </Link>
      )}

      <BookmarkHeader bookmark={bookmark} headingRef={heading} />

      <SummaryActions
        bookmark={bookmark}
        lang={lang}
        onLangChange={
          offersLanguageSwitch
            ? (next) => setJapaneseShownFor(next === 'ja' ? (bookmark.summary ?? null) : null)
            : undefined
        }
        isSwitchDisabled={isGenerating}
        isTogglingRead={isTogglingRead}
        onToggleRead={handleToggleRead}
        menuItems={menuItems}
      />
      {readToggleFailed && (
        <p className="m-0 mt-2 flex items-center gap-2 text-sm text-red-700">
          <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
          Couldn&apos;t save the read state.
        </p>
      )}
      {deletion.deleteFailed && (
        <p className="m-0 mt-2 flex items-center gap-2 text-sm text-red-700">
          <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
          Couldn&apos;t delete this bookmark.
        </p>
      )}
      {(deletion.isConfirming || deletion.isDeleting) && (
        <div className="mt-3">
          <DeleteConfirmation
            label={describeBookmark(bookmark)}
            isDeleting={deletion.isDeleting}
            onConfirm={() => void deletion.confirm()}
            onCancel={deletion.cancel}
          />
        </div>
      )}

      <h2 className="sr-only">Summary</h2>

      <SummarySection
        summary={bookmark.summary}
        shownText={showingTranslation && storedTranslation ? storedTranslation : bookmark.summary}
        isGenerating={isGenerating}
        regenerateState={regenerateState}
        emptyState={emptyState}
        onGenerate={handleGenerate}
      />

      <ArticleChat key={bookmark.id} bookmarkId={bookmark.id} />
    </div>
  )
}
