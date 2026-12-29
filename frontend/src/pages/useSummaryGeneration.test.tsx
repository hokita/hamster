import { act, renderHook } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return { ApiError: actual.ApiError, api: { getBookmark: vi.fn(), generateSummary: vi.fn() } }
})

import { api, ApiError, type Bookmark } from '../api'
import { makeBookmark } from '../testing/fixtures'
import { isFreshRunning } from './bookmarkSync'
import { useSummaryGeneration } from './useSummaryGeneration'

const article = makeBookmark({ id: '1', title: 'Example Article' })
const video = makeBookmark({
  id: '1',
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  title: 'A Video',
  videoId: 'dQw4w9WgXcQ',
})

function runningFor(ms: number) {
  return { status: 'running' as const, updatedAt: new Date(Date.now() - ms).toISOString() }
}

const adopt = (result: Bookmark) => result

function useHarness(id: string, initial: Bookmark, notifyChanged: () => void) {
  const [bookmark, setBookmark] = useState<Bookmark | null>(initial)
  const [now] = useState(() => Date.now())
  const fetchCounter = useRef(0)
  const videoState = bookmark?.videoId ? bookmark.videoSummaryState : undefined
  const generation = useSummaryGeneration({
    id,
    bookmark,
    setBookmark,
    adopt,
    fetchCounter,
    notifyChanged,
    videoState,
    videoRunning: isFreshRunning(videoState, now),
  })
  return { bookmark, ...generation }
}

function renderGeneration(initial: Bookmark, notifyChanged = vi.fn()) {
  return renderHook(({ id }) => useHarness(id, initial, notifyChanged), {
    initialProps: { id: initial.id },
  })
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('useSummaryGeneration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('polls a bookmark with no summary 45 times, then stops', async () => {
    vi.mocked(api.getBookmark).mockResolvedValue(article)
    renderGeneration(article)

    await advance(200_000)

    expect(api.getBookmark).toHaveBeenCalledTimes(45)
  })

  it('polls a running video up to 300 times', async () => {
    const running = { ...video, videoSummaryState: runningFor(1000) }
    vi.mocked(api.getBookmark).mockResolvedValue(running)
    renderGeneration(running)

    await advance(700_000)

    expect(api.getBookmark).toHaveBeenCalledTimes(300)
  })

  it('keeps the old summary and marks it superseded when a regenerate fails', async () => {
    const summarized = { ...article, summary: 'First take.', labels: ['a'] }
    vi.mocked(api.generateSummary).mockRejectedValue(new ApiError(502, 'summarizer_unavailable'))
    vi.mocked(api.getBookmark).mockResolvedValue(summarized)
    const { result } = renderGeneration(summarized)

    await act(() => result.current.generate())

    expect(result.current.bookmark?.summary).toBe('First take.')
    expect(result.current.supersededSummary).toBe('First take.')
    expect(result.current.generateFailed).toBe(true)
    expect(result.current.generateFailureCode).toBe('summarizer_unavailable')
    expect(result.current.isGenerating).toBe(false)
  })

  it('adopts the running state when another instance is already summarizing the video', async () => {
    const running = { ...video, videoSummaryState: runningFor(30_000) }
    vi.mocked(api.generateSummary).mockRejectedValue(new ApiError(409, 'video_summary_running'))
    vi.mocked(api.getBookmark).mockResolvedValue(running)
    const { result } = renderGeneration(video)

    await act(() => result.current.generate())

    expect(result.current.bookmark?.videoSummaryState).toEqual(running.videoSummaryState)
    expect(result.current.generateFailed).toBe(false)
  })

  it('tells the list and drops the result when the id changes mid-request', async () => {
    const notifyChanged = vi.fn()
    let resolve!: (value: { summary: string }) => void
    vi.mocked(api.generateSummary).mockReturnValue(
      new Promise((settle) => {
        resolve = settle
      })
    )
    const summarized = { ...article, summary: 'Old.', labels: ['a'] }
    const { result, rerender } = renderGeneration(summarized, notifyChanged)

    let pending!: Promise<void>
    act(() => {
      pending = result.current.generate()
    })
    rerender({ id: '2' })
    await act(async () => {
      resolve({ summary: 'New.' })
      await pending
    })

    expect(notifyChanged).toHaveBeenCalled()
    expect(result.current.bookmark?.summary).toBe('Old.')
    expect(result.current.watchedSummary).toBeNull()
  })

  it('reset clears an earlier failure', async () => {
    vi.mocked(api.generateSummary).mockRejectedValue(new ApiError(502))
    vi.mocked(api.getBookmark).mockRejectedValue(new Error('offline'))
    const { result } = renderGeneration({ ...article, summary: 'First take.', labels: ['a'] })
    await act(() => result.current.generate())

    act(() => result.current.reset())

    expect(result.current.generateFailed).toBe(false)
    expect(result.current.generateFailureCode).toBeUndefined()
    expect(result.current.supersededSummary).toBeNull()
  })
})
