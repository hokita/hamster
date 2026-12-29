import { useCallback, useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { api } from '../api'
import type { Bookmark } from '../api'
import { loadErrorOf } from '../loadError'
import type { LoadError } from '../loadError'
import { VIDEO_RUNNING_STALE_MS, isFreshRunning } from './bookmarkSync'

interface BookmarkLoadOptions {
  id: string | undefined
  bookmark: Bookmark | null
  setBookmark: Dispatch<SetStateAction<Bookmark | null>>
  adopt: (result: Bookmark, issuedFetchId: number) => Bookmark
  fetchCounter: { current: number }
}

function useStaleRunningClock(runningSince: string | undefined) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (runningSince === undefined) return
    const msUntilStale = Date.parse(runningSince) + VIDEO_RUNNING_STALE_MS - Date.now()
    const timeoutId = setTimeout(() => setNow(Date.now()), Math.max(0, msUntilStale))
    return () => clearTimeout(timeoutId)
  }, [runningSince])
  const tick = useCallback(() => setNow(Date.now()), [])
  return { now, tick }
}

interface LoadHandlers {
  loaded: (result: Bookmark, issuedFetchId: number) => void
  failed: (error: LoadError) => void
  settled: () => void
}

function startLoad(id: string, fetchIdRef: { current: number }, handlers: LoadHandlers) {
  let cancelled = false
  const fid = ++fetchIdRef.current
  api
    .getBookmark(id)
    .then((result) => {
      if (!cancelled) handlers.loaded(result, fid)
    })
    .catch((error: unknown) => {
      if (!cancelled) handlers.failed(loadErrorOf(error))
    })
    .finally(() => {
      if (!cancelled) handlers.settled()
    })
  return () => {
    cancelled = true
  }
}

export function useBookmarkLoad(options: BookmarkLoadOptions) {
  const { id, bookmark, setBookmark, adopt, fetchCounter: fetchIdRef } = options
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<LoadError | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const videoState = bookmark?.videoId ? bookmark.videoSummaryState : undefined
  const clock = useStaleRunningClock(
    videoState?.status === 'running' ? videoState.updatedAt : undefined
  )
  const { tick } = clock

  useEffect(() => {
    if (!id) return
    return startLoad(id, fetchIdRef, {
      loaded: (result, fid) => {
        setBookmark(adopt(result, fid))
        tick()
      },
      failed: setLoadError,
      settled: () => setIsLoading(false),
    })
  }, [id, loadAttempt, adopt, setBookmark, fetchIdRef, tick])

  return {
    isLoading,
    loadError,
    videoState,
    videoRunning: isFreshRunning(videoState, clock.now),
    retry: () => {
      setLoadError(null)
      setIsLoading(true)
      setLoadAttempt((attempt) => attempt + 1)
    },
    reset: () => {
      setIsLoading(true)
      setLoadError(null)
    },
  }
}
