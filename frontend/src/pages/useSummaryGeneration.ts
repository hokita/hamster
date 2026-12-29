import { useEffect, useMemo, useReducer, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { api } from '../api'
import type { Bookmark, VideoSummaryState } from '../api'
import { textLanguage } from '../textLanguage'
import { errorCode, pollAdvance } from './bookmarkSync'

const POLL_INTERVAL_MS = 2000
const MAX_POLL_ATTEMPTS = 45
const MAX_VIDEO_POLL_ATTEMPTS = 300
const VIDEO_SUMMARY_RUNNING = 'video_summary_running'

interface GenerationState {
  isGenerating: boolean
  generateFailed: boolean
  generateFailureCode: string | undefined
  watchedSummary: string | null
  supersededSummary: string | null
}

type GenerationEvent =
  | { type: 'started' }
  | { type: 'watched'; summary: string }
  | { type: 'recovered' }
  | { type: 'failed'; code: string | undefined; summaryBefore: string | undefined }
  | { type: 'settled' }
  | { type: 'reset' }

const initialState: GenerationState = {
  isGenerating: false,
  generateFailed: false,
  generateFailureCode: undefined,
  watchedSummary: null,
  supersededSummary: null,
}

function reduce(state: GenerationState, event: GenerationEvent): GenerationState {
  switch (event.type) {
    case 'started':
      return {
        ...state,
        isGenerating: true,
        generateFailed: false,
        generateFailureCode: undefined,
        supersededSummary: null,
      }
    case 'watched':
      return { ...state, watchedSummary: event.summary }
    case 'recovered':
      return { ...state, generateFailed: false, supersededSummary: null }
    case 'failed':
      return {
        ...state,
        generateFailed: true,
        generateFailureCode: event.code,
        supersededSummary: event.summaryBefore || state.supersededSummary,
      }
    case 'settled':
      return { ...state, isGenerating: false }
    case 'reset':
      return initialState
  }
}

interface SummaryGenerationOptions {
  id: string | undefined
  bookmark: Bookmark | null
  setBookmark: Dispatch<SetStateAction<Bookmark | null>>
  adopt: (result: Bookmark, issuedFetchId: number) => Bookmark
  fetchCounter: { current: number }
  notifyChanged: () => void
  videoState: VideoSummaryState | undefined
  videoRunning: boolean
}

interface GenerationContext extends Omit<SummaryGenerationOptions, 'id' | 'bookmark'> {
  dispatch: Dispatch<GenerationEvent>
  isCurrent: (id: string) => boolean
}

function needsPolling(
  bookmark: Bookmark,
  {
    watchedSummary,
    supersededSummary,
  }: Pick<GenerationState, 'watchedSummary' | 'supersededSummary'>,
  videoRunning: boolean
): boolean {
  const awaitingTranslation = Boolean(
    bookmark.summary &&
    bookmark.summary === watchedSummary &&
    !bookmark.summaryTranslation &&
    textLanguage(bookmark.summary) === 'en'
  )
  const settled =
    bookmark.summary &&
    bookmark.summary !== supersededSummary &&
    bookmark.labels &&
    !videoRunning &&
    !awaitingTranslation
  return !settled
}

function withRunningState(previous: Bookmark | null): Bookmark | null {
  return previous
    ? {
        ...previous,
        videoSummaryState: { status: 'running', updatedAt: new Date().toISOString() },
      }
    : previous
}

async function recoverFromFailure(
  context: GenerationContext,
  requestedId: string,
  summaryBefore: string | undefined,
  code: string | undefined
) {
  const { setBookmark, adopt, fetchCounter, notifyChanged, dispatch, isCurrent } = context
  const switchedAway = () => {
    if (isCurrent(requestedId)) return false
    notifyChanged()
    return true
  }
  if (switchedAway()) return
  const fid = ++fetchCounter.current
  const refreshed = await api.getBookmark(requestedId).catch(() => null)
  if (refreshed) {
    if (switchedAway()) return
    if (refreshed.summary && refreshed.summary !== summaryBefore) {
      setBookmark(adopt(refreshed, fid))
      dispatch({ type: 'watched', summary: refreshed.summary })
      notifyChanged()
      return
    }
    if (code === VIDEO_SUMMARY_RUNNING) return setBookmark(adopt(refreshed, fid))
  }
  if (switchedAway()) return
  if (code === VIDEO_SUMMARY_RUNNING) return setBookmark(withRunningState)
  dispatch({ type: 'failed', code, summaryBefore })
}

async function runGeneration(
  context: GenerationContext,
  requestedId: string,
  summaryBefore: string | undefined
) {
  const { setBookmark, notifyChanged, dispatch, isCurrent } = context
  dispatch({ type: 'started' })
  setBookmark((previous) =>
    previous?.videoSummaryState ? { ...previous, videoSummaryState: undefined } : previous
  )
  try {
    const { summary, shortSummary, labels } = await api.generateSummary(requestedId)
    notifyChanged()
    if (!isCurrent(requestedId)) return
    setBookmark((previous) =>
      previous
        ? { ...previous, summary, shortSummary, labels, summaryTranslation: undefined }
        : previous
    )
    dispatch({ type: 'watched', summary })
  } catch (error) {
    await recoverFromFailure(context, requestedId, summaryBefore, errorCode(error))
  } finally {
    if (isCurrent(requestedId)) dispatch({ type: 'settled' })
  }
}

interface PollLinks {
  setBookmark: Dispatch<SetStateAction<Bookmark | null>>
  adopt: (result: Bookmark, issuedFetchId: number) => Bookmark
  fetchCounter: { current: number }
  notifyChanged: () => void
  dispatch: Dispatch<GenerationEvent>
  latestId: { current: string | undefined }
}

interface PollRun {
  id: string
  shown: Bookmark
  supersededSummary: string | null
  maxAttempts: number
  links: PollLinks
}

function applyPolled(
  { shown, supersededSummary, links }: PollRun,
  polled: Bookmark,
  stale: boolean
) {
  const advance = pollAdvance(polled, shown, supersededSummary)
  if (!advance.anyAdvanced) return
  links.notifyChanged()
  if (stale) return
  links.setBookmark(polled)
  if (advance.summaryAdvanced && polled.summary)
    links.dispatch({ type: 'watched', summary: polled.summary })
  if (advance.summaryAdvanced || (advance.labelsAdvanced && polled.labels))
    links.dispatch({ type: 'recovered' })
}

function startPolling(run: PollRun): () => void {
  const { id, maxAttempts, links } = run
  let cancelled = false
  let attempts = 0
  const intervalId = setInterval(() => {
    attempts += 1
    if (attempts >= maxAttempts) clearInterval(intervalId)
    const fid = ++links.fetchCounter.current
    api
      .getBookmark(id)
      .then((result) => {
        const stale = cancelled || id !== links.latestId.current
        applyPolled(run, stale ? result : links.adopt(result, fid), stale)
      })
      .catch(() => {})
  }, POLL_INTERVAL_MS)
  return () => {
    cancelled = true
    clearInterval(intervalId)
  }
}

function useSummaryPolling(
  { id, bookmark, videoState, videoRunning }: SummaryGenerationOptions,
  { isGenerating, watchedSummary, supersededSummary }: GenerationState,
  links: PollLinks
) {
  useEffect(() => {
    if (!id || !bookmark || isGenerating) return
    if (!needsPolling(bookmark, { watchedSummary, supersededSummary }, videoRunning)) return
    if (videoState && !videoRunning) return
    const maxAttempts = videoRunning ? MAX_VIDEO_POLL_ATTEMPTS : MAX_POLL_ATTEMPTS
    return startPolling({ id, shown: bookmark, supersededSummary, maxAttempts, links })
  }, [
    id,
    bookmark,
    isGenerating,
    watchedSummary,
    supersededSummary,
    videoState,
    videoRunning,
    links,
  ])
}

export function useSummaryGeneration(options: SummaryGenerationOptions) {
  const [state, dispatch] = useReducer(reduce, initialState)
  const latestId = useRef(options.id)
  useEffect(() => {
    latestId.current = options.id
  }, [options.id])
  const { id, bookmark, setBookmark, adopt, fetchCounter, notifyChanged } = options
  const links = useMemo(
    () => ({ setBookmark, adopt, fetchCounter, notifyChanged, dispatch, latestId }),
    [setBookmark, adopt, fetchCounter, notifyChanged]
  )
  useSummaryPolling(options, state, links)

  const context: GenerationContext = {
    ...options,
    dispatch,
    isCurrent: (requestedId) => requestedId === latestId.current,
  }
  return {
    ...state,
    generate: () => (id ? runGeneration(context, id, bookmark?.summary) : Promise.resolve()),
    reset: () => dispatch({ type: 'reset' }),
  }
}
