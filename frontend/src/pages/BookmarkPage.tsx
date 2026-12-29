import { useEffect, useRef, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons'
import type { Bookmark } from '../api'
import { useBookmarkLoad } from './useBookmarkLoad'
import { useSummaryGeneration } from './useSummaryGeneration'
import { describeEmptyState, describeRegenerateState } from './summaryState'
import { describeSummaryLanguage } from './summaryLanguage'
import { useBookmarkDelete } from './useBookmarkDelete'
import { useReadState } from './useReadState'
import { describeBookmark } from '../bookmarkLabel'
import DeleteConfirmation from '../components/DeleteConfirmation'
import ArticleChat from '../components/ArticleChat'
import SummaryActions from '../components/SummaryActions'
import ActionError from '../components/ActionError'
import { useLatestCallback } from '../useLatestCallback'
import BookmarkHeader from '../components/BookmarkHeader'
import SummarySection from '../components/SummarySection'
import BookmarkLoadError from '../components/BookmarkLoadError'
import LoadingStatus from '../components/LoadingStatus'

interface BookmarkPageProps {
  inPane?: boolean
  onChanged?: () => void
}

export default function BookmarkPage({ inPane = false, onChanged }: BookmarkPageProps) {
  const { id } = useParams<{ id: string }>()
  const notifyChanged = useLatestCallback(onChanged)
  const deletion = useBookmarkDelete(id, notifyChanged)
  const heading = useRef<HTMLHeadingElement>(null)
  const [bookmark, setBookmark] = useState<Bookmark | null>(null)
  const [japaneseShownFor, setJapaneseShownFor] = useState<string | null>(null)
  const bookmarkFetchId = useRef(0)
  const readState = useReadState({
    id,
    bookmark,
    setBookmark,
    fetchCounter: bookmarkFetchId,
    notifyChanged,
  })
  const adopt = readState.adopt
  const load = useBookmarkLoad({ id, bookmark, setBookmark, adopt, fetchCounter: bookmarkFetchId })
  const { isLoading, videoState, videoRunning } = load
  const generation = useSummaryGeneration({
    id,
    bookmark,
    setBookmark,
    adopt,
    fetchCounter: bookmarkFetchId,
    notifyChanged,
    videoState,
    videoRunning,
  })
  const [loadedId, setLoadedId] = useState(id)
  if (loadedId !== id) {
    setLoadedId(id)
    load.reset()
    setBookmark(null)
    generation.reset()
    setJapaneseShownFor(null)
  }

  const shownBookmarkId = isLoading ? undefined : bookmark?.id
  useEffect(() => {
    if (inPane && shownBookmarkId) heading.current?.focus()
  }, [inPane, shownBookmarkId])

  if (isLoading) {
    return <LoadingStatus label="Loading bookmark" />
  }

  if (!bookmark) {
    return <BookmarkLoadError error={load.loadError ?? 'failed'} onRetry={load.retry} />
  }

  const language = describeSummaryLanguage(bookmark, japaneseShownFor)
  const { isGenerating, generateFailed, generateFailureCode } = generation
  const summaryFacts = {
    isGenerating,
    generateFailed,
    generateFailureCode,
    videoState,
    videoRunning,
  }
  const emptyState = describeEmptyState(summaryFacts)

  const regenerateState = describeRegenerateState(summaryFacts)

  const offersRegenerate = Boolean(bookmark.summary) && (regenerateState?.offersButton ?? true)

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
        lang={language.lang}
        onLangChange={
          language.offersSwitch
            ? (next) => setJapaneseShownFor(next === 'ja' ? (bookmark.summary ?? null) : null)
            : undefined
        }
        isSwitchDisabled={isGenerating}
        isTogglingRead={readState.isToggling}
        onToggleRead={readState.toggle}
        regenerate={
          offersRegenerate
            ? {
                isRunning: isGenerating,
                isBlocked: Boolean(regenerateState?.running),
                onSelect: () => void generation.generate(),
              }
            : null
        }
        onDelete={deletion.askToConfirm}
      />
      {readState.failed && <ActionError message="Couldn't save the read state." />}
      {deletion.deleteFailed && <ActionError message="Couldn't delete this bookmark." />}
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
        shownText={language.shownText}
        isGenerating={isGenerating}
        regenerateState={regenerateState}
        emptyState={emptyState}
        onGenerate={generation.generate}
      />

      <ArticleChat key={bookmark.id} bookmarkId={bookmark.id} />
    </div>
  )
}
