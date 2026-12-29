import { act, renderHook } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return { ApiError: actual.ApiError, api: { getBookmark: vi.fn() } }
})

import { api, ApiError, type Bookmark } from '../api'
import { makeBookmark } from '../testing/fixtures'
import { VIDEO_RUNNING_STALE_MS } from './bookmarkSync'
import { useBookmarkLoad } from './useBookmarkLoad'

const article = makeBookmark({ id: '1', title: 'Example Article' })

const adopt = (result: Bookmark) => result

function useHarness(id: string) {
  const [bookmark, setBookmark] = useState<Bookmark | null>(null)
  const fetchCounter = useRef(0)
  const load = useBookmarkLoad({ id, bookmark, setBookmark, adopt, fetchCounter })
  return { bookmark, ...load }
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('useBookmarkLoad', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('loads the bookmark and stops loading', async () => {
    vi.mocked(api.getBookmark).mockResolvedValue(article)
    const { result } = renderHook(() => useHarness('1'))
    expect(result.current.isLoading).toBe(true)

    await advance(0)

    expect(result.current.bookmark).toEqual(article)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.loadError).toBeNull()
  })

  it('reports a missing bookmark as not-found', async () => {
    vi.mocked(api.getBookmark).mockRejectedValue(new ApiError(404))
    const { result } = renderHook(() => useHarness('1'))

    await advance(0)

    expect(result.current.loadError).toBe('not-found')
    expect(result.current.isLoading).toBe(false)
  })

  it('loads again on retry after a failure', async () => {
    vi.mocked(api.getBookmark)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(article)
    const { result } = renderHook(() => useHarness('1'))
    await advance(0)
    expect(result.current.loadError).toBe('failed')

    act(() => result.current.retry())
    expect(result.current.isLoading).toBe(true)
    await advance(0)

    expect(result.current.bookmark).toEqual(article)
    expect(result.current.loadError).toBeNull()
  })

  it('stops treating a video as running once its running state goes stale', async () => {
    const running = makeBookmark({
      id: '1',
      videoId: 'dQw4w9WgXcQ',
      videoSummaryState: { status: 'running', updatedAt: new Date().toISOString() },
    })
    vi.mocked(api.getBookmark).mockResolvedValue(running)
    const { result } = renderHook(() => useHarness('1'))
    await advance(0)
    expect(result.current.videoRunning).toBe(true)

    await advance(VIDEO_RUNNING_STALE_MS)

    expect(result.current.videoState).toEqual(running.videoSummaryState)
    expect(result.current.videoRunning).toBe(false)
  })

  it('ignores the running state of a bookmark that is not a video', async () => {
    const page = makeBookmark({
      id: '1',
      videoSummaryState: { status: 'running', updatedAt: new Date().toISOString() },
    })
    vi.mocked(api.getBookmark).mockResolvedValue(page)
    const { result } = renderHook(() => useHarness('1'))
    await advance(0)

    expect(result.current.videoState).toBeUndefined()
    expect(result.current.videoRunning).toBe(false)
  })
})
