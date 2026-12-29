import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../api', () => ({
  api: {
    listBookmarks: vi.fn(),
    createBookmark: vi.fn(),
    generateSummary: vi.fn(),
  },
}))
vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }))

import { signOut } from 'firebase/auth'
import { api } from '../api'
import type { Bookmark } from '../api'
import BookmarksPage from './BookmarksPage'
import { makeBookmark } from '../testing/fixtures'

const LOAD_ERROR = "Couldn't load your bookmarks. Check your connection, then retry."

function renderPage() {
  return render(
    <MemoryRouter>
      <BookmarksPage />
    </MemoryRouter>
  )
}

describe('BookmarksPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.listBookmarks).mockResolvedValue([])
    vi.mocked(api.generateSummary).mockResolvedValue({ summary: 'A summary.' })
  })

  it('loads and shows bookmarks on mount', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue([
      makeBookmark({
        id: '1',
        url: 'https://example.com',
        title: 'Example Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    renderPage()
    expect(await screen.findByRole('link', { name: /Example Site/ })).toBeInTheDocument()
  })

  it('adds a bookmark and refreshes the list', async () => {
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    vi.mocked(api.listBookmarks).mockResolvedValue([
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByRole('link', { name: /New Site/ })).toBeInTheDocument()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(3))
  })

  it('shows an error message when loading bookmarks fails', async () => {
    vi.mocked(api.listBookmarks).mockRejectedValue(new Error('network error'))
    renderPage()
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument()
  })

  it('retries a failed load and shows the bookmarks once it succeeds', async () => {
    vi.mocked(api.listBookmarks)
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce([
        {
          id: '1',
          url: 'https://example.com',
          title: 'Example Site',
          isRead: false,
          createdAt: '2024-01-01T00:00:00.000Z',
        },
      ])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('link', { name: /Example Site/ })).toBeInTheDocument()
    expect(screen.queryByText(LOAD_ERROR)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('shows the loading indicator instead of the error while a retry is in flight', async () => {
    vi.mocked(api.listBookmarks)
      .mockRejectedValueOnce(new Error('network error'))
      .mockReturnValueOnce(new Promise(() => {}))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()
    expect(screen.queryByText(LOAD_ERROR)).not.toBeInTheDocument()
  })

  it('keeps Retry available when the retry fails too', async () => {
    vi.mocked(api.listBookmarks).mockRejectedValue(new Error('network error'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('offers no Retry for a failed add', async () => {
    vi.mocked(api.createBookmark).mockRejectedValue(new Error('network error'))
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByText('Failed to add bookmark.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('does not show the empty-state message when the initial load fails', async () => {
    vi.mocked(api.listBookmarks).mockRejectedValue(new Error('network error'))
    renderPage()
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument()
    expect(
      screen.queryByText('No bookmarks yet — paste a URL above to add one.')
    ).not.toBeInTheDocument()
  })

  it('still shows the empty-state message alongside the error when adding fails on an already-verified-empty list', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue([])
    renderPage()
    expect(
      await screen.findByText('No bookmarks yet — paste a URL above to add one.')
    ).toBeInTheDocument()

    vi.mocked(api.createBookmark).mockRejectedValue(new Error('network error'))
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByText('Failed to add bookmark.')).toBeInTheDocument()
    expect(screen.getByText('No bookmarks yet — paste a URL above to add one.')).toBeInTheDocument()
  })

  it('ignores a stale mount-fetch response that resolves after a newer add', async () => {
    let resolveMountFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const mountFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveMountFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(mountFetchPromise)
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )

    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    vi.mocked(api.listBookmarks).mockResolvedValue([
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByRole('link', { name: /New Site/ })).toBeInTheDocument()
    await waitFor(() => expect(api.generateSummary).toHaveBeenCalled())

    resolveMountFetch([])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByRole('link', { name: /New Site/ })).toBeInTheDocument()
  })

  it('keeps the add-failure error visible even if a slower, earlier load succeeds afterward', async () => {
    let resolveMountFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const mountFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveMountFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(mountFetchPromise)
    vi.mocked(api.createBookmark).mockRejectedValue(new Error('network error'))

    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByText('Failed to add bookmark.')).toBeInTheDocument()

    resolveMountFetch([])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByText('Failed to add bookmark.')).toBeInTheDocument()
  })

  it('signs out when the sign out button is clicked', async () => {
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(signOut).toHaveBeenCalled()
  })

  it('shows an error message when adding a bookmark fails', async () => {
    vi.mocked(api.createBookmark).mockRejectedValue(new Error('network error'))
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByText('Failed to add bookmark.')).toBeInTheDocument()
  })

  it('shows a loading indicator until the initial fetch resolves, then hides it', async () => {
    let resolveMountFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const mountFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveMountFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(mountFetchPromise)

    renderPage()
    expect(screen.getByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()

    resolveMountFetch([])
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Loading bookmarks' })).not.toBeInTheDocument()
    )
  })

  it('hides the loading indicator even when the initial fetch fails', async () => {
    vi.mocked(api.listBookmarks).mockRejectedValueOnce(new Error('network error'))
    renderPage()
    await screen.findByText(LOAD_ERROR)
    expect(screen.queryByRole('status', { name: 'Loading bookmarks' })).not.toBeInTheDocument()
  })

  it('keeps the loading spinner visible when a stale mount-fetch resolves before a newer refresh completes', async () => {
    let resolveMountFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const mountFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveMountFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(mountFetchPromise)

    let resolveRefreshFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const refreshFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveRefreshFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(refreshFetchPromise)
    vi.mocked(api.listBookmarks).mockResolvedValueOnce([
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )

    renderPage()
    expect(screen.getByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(2))

    resolveMountFetch([])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()

    resolveRefreshFetch([
      makeBookmark({
        id: '2',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Loading bookmarks' })).not.toBeInTheDocument()
    )
    expect(screen.getByRole('link', { name: /New Site/ })).toBeInTheDocument()
  })

  it('clears the loading spinner even when an add fails before the initial fetch settles', async () => {
    let resolveMountFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const mountFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveMountFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(mountFetchPromise)
    vi.mocked(api.createBookmark).mockRejectedValue(new Error('network error'))

    renderPage()
    expect(screen.getByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await screen.findByText('Failed to add bookmark.')

    expect(screen.getByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()

    resolveMountFetch([])
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Loading bookmarks' })).not.toBeInTheDocument()
    )
  })

  it('still applies the initial list even when an earlier add failed before it settled', async () => {
    let resolveMountFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const mountFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveMountFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(mountFetchPromise)
    vi.mocked(api.createBookmark).mockRejectedValue(new Error('network error'))

    renderPage()
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await screen.findByText('Failed to add bookmark.')

    resolveMountFetch([
      makeBookmark({
        id: '1',
        url: 'https://example.com',
        title: 'Example Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    expect(await screen.findByRole('link', { name: /Example Site/ })).toBeInTheDocument()
    expect(screen.getByText('Failed to add bookmark.')).toBeInTheDocument()
  })

  it('generates a summary for the bookmark it just created', async () => {
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    await waitFor(() => expect(api.generateSummary).toHaveBeenCalledWith('42'))
  })

  it('refreshes the list once the summary lands, and the refreshed data is what renders', async () => {
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    vi.mocked(api.listBookmarks).mockResolvedValueOnce([
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    vi.mocked(api.listBookmarks).mockResolvedValueOnce([
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site (summarized)',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByRole('link', { name: /New Site \(summarized\)/ })).toBeInTheDocument()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(3))
  })

  it('shows "Summarizing…" for the newly added bookmark while its summary is generating', async () => {
    let resolveGenerateSummary!: (value: { summary: string }) => void
    const generateSummaryPromise = new Promise<{ summary: string }>((resolve) => {
      resolveGenerateSummary = resolve
    })
    vi.mocked(api.generateSummary).mockReturnValueOnce(generateSummaryPromise)
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    vi.mocked(api.listBookmarks).mockResolvedValue([
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByText('Summarizing…')).toBeInTheDocument()

    resolveGenerateSummary({ summary: 'A summary.' })
    await waitFor(() => expect(screen.queryByText('Summarizing…')).not.toBeInTheDocument())
  })

  it('does not clear an unrelated, newer add-failure error when a background summary refresh lands late', async () => {
    let resolveGenerateSummaryA!: (value: { summary: string }) => void
    const generateSummaryAPromise = new Promise<{ summary: string }>((resolve) => {
      resolveGenerateSummaryA = resolve
    })
    vi.mocked(api.generateSummary).mockReturnValueOnce(generateSummaryAPromise)

    vi.mocked(api.createBookmark)
      .mockResolvedValueOnce(
        makeBookmark({
          id: 'A',
          url: 'https://example.com/a',
          title: 'Site A',
          createdAt: '2024-01-01T00:00:00.000Z',
        })
      )
      .mockRejectedValueOnce(new Error('network error'))

    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com/a' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await waitFor(() => expect(api.generateSummary).toHaveBeenCalledWith('A'))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com/b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    expect(await screen.findByText('Failed to add bookmark.')).toBeInTheDocument()

    resolveGenerateSummaryA({ summary: 'A summary.' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByText('Failed to add bookmark.')).toBeInTheDocument()
  })

  it('applies a foreground refresh that resolves after a background refresh has already failed', async () => {
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    let resolveSummaryEarlier!: (value: { summary: string }) => void
    const summaryEarlierPromise = new Promise<{ summary: string }>((resolve) => {
      resolveSummaryEarlier = resolve
    })
    vi.mocked(api.generateSummary).mockReturnValueOnce(summaryEarlierPromise)
    vi.mocked(api.createBookmark).mockResolvedValueOnce(
      makeBookmark({
        id: 'earlier',
        url: 'https://example.com/earlier',
        title: 'Earlier',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    vi.mocked(api.listBookmarks).mockResolvedValueOnce([
      makeBookmark({
        id: 'earlier',
        url: 'https://example.com/earlier',
        title: 'Earlier',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    fireEvent.change(screen.getByLabelText('URL'), {
      target: { value: 'https://example.com/earlier' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await waitFor(() => expect(api.generateSummary).toHaveBeenCalledWith('earlier'))

    let resolveForegroundFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const foregroundFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveForegroundFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(foregroundFetchPromise)
    vi.mocked(api.createBookmark).mockResolvedValueOnce(
      makeBookmark({
        id: 'new',
        url: 'https://example.com/new',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    vi.mocked(api.generateSummary).mockReturnValueOnce(new Promise(() => {}))

    let rejectBackgroundFetch!: (error: Error) => void
    const backgroundFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (_resolve, reject) => {
        rejectBackgroundFetch = reject
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(backgroundFetchPromise)

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com/new' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(3))

    resolveSummaryEarlier({ summary: 'A summary.' })
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(4))

    rejectBackgroundFetch(new Error('network error'))
    await new Promise((resolve) => setTimeout(resolve, 0))

    resolveForegroundFetch([
      makeBookmark({
        id: 'earlier',
        url: 'https://example.com/earlier',
        title: 'Earlier',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
      makeBookmark({
        id: 'new',
        url: 'https://example.com/new',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    expect(await screen.findByRole('link', { name: /New Site/ })).toBeInTheDocument()
    expect(screen.queryByText(LOAD_ERROR)).not.toBeInTheDocument()
    expect(screen.queryByText('Failed to add bookmark.')).not.toBeInTheDocument()
  })

  it('does not let a slow older refresh response overwrite a newer one already applied', async () => {
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    let resolveSummaryOld!: (value: { summary: string }) => void
    const summaryOldPromise = new Promise<{ summary: string }>((resolve) => {
      resolveSummaryOld = resolve
    })
    vi.mocked(api.generateSummary).mockReturnValueOnce(summaryOldPromise)
    vi.mocked(api.createBookmark).mockResolvedValueOnce(
      makeBookmark({
        id: 'old',
        url: 'https://example.com/old',
        title: 'Old Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    vi.mocked(api.listBookmarks).mockResolvedValueOnce([
      makeBookmark({
        id: 'old',
        url: 'https://example.com/old',
        title: 'Old Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com/old' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))
    await waitFor(() => expect(api.generateSummary).toHaveBeenCalledWith('old'))

    let resolveOldBackgroundFetch!: (value: Awaited<ReturnType<typeof api.listBookmarks>>) => void
    const oldBackgroundFetchPromise = new Promise<Awaited<ReturnType<typeof api.listBookmarks>>>(
      (resolve) => {
        resolveOldBackgroundFetch = resolve
      }
    )
    vi.mocked(api.listBookmarks).mockReturnValueOnce(oldBackgroundFetchPromise)

    resolveSummaryOld({ summary: 'A summary.' })
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(3))

    vi.mocked(api.createBookmark).mockResolvedValueOnce(
      makeBookmark({
        id: 'new',
        url: 'https://example.com/new',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    vi.mocked(api.listBookmarks).mockResolvedValueOnce([
      makeBookmark({
        id: 'old',
        url: 'https://example.com/old',
        title: 'Old Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
      makeBookmark({
        id: 'new',
        url: 'https://example.com/new',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    vi.mocked(api.generateSummary).mockReturnValueOnce(new Promise(() => {}))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com/new' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByRole('link', { name: /New Site/ })).toBeInTheDocument()

    resolveOldBackgroundFetch([
      makeBookmark({
        id: 'old',
        url: 'https://example.com/old',
        title: 'Old Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByRole('link', { name: /New Site/ })).toBeInTheDocument()
  })

  it('does not surface an error when summary generation fails', async () => {
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    vi.mocked(api.generateSummary).mockRejectedValue(new Error('API error: 502'))
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    await waitFor(() => expect(api.generateSummary).toHaveBeenCalled())
    expect(screen.queryByText('Failed to add bookmark.')).not.toBeInTheDocument()
  })

  it('clears the summarizing state when summary generation fails', async () => {
    let rejectGenerateSummary!: (reason: Error) => void
    vi.mocked(api.generateSummary).mockReturnValueOnce(
      new Promise<{ summary: string }>((_resolve, reject) => {
        rejectGenerateSummary = reject
      })
    )
    vi.mocked(api.createBookmark).mockResolvedValue(
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
    )
    renderPage()
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(1))

    vi.mocked(api.listBookmarks).mockResolvedValue([
      makeBookmark({
        id: '42',
        url: 'https://example.com',
        title: 'New Site',
        createdAt: '2024-01-01T00:00:00.000Z',
      }),
    ])

    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(await screen.findByText('Summarizing…')).toBeInTheDocument()

    rejectGenerateSummary(new Error('API error: 502'))
    await waitFor(() => expect(screen.queryByText('Summarizing…')).not.toBeInTheDocument())
    expect(screen.queryByText('Failed to add bookmark.')).not.toBeInTheDocument()
  })
})

describe('BookmarksPage read filter', () => {
  const unreadBookmark = {
    id: '1',
    url: 'https://example.com',
    title: 'Unread Site',
    isRead: false,
    createdAt: '2024-01-01T00:00:00.000Z',
  }
  const readBookmark = {
    id: '2',
    url: 'https://other.example',
    title: 'Read Site',
    isRead: true,
    createdAt: '2024-01-01T00:00:00.000Z',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.listBookmarks).mockResolvedValue([unreadBookmark, readBookmark])
    vi.mocked(api.generateSummary).mockReturnValue(new Promise(() => {}))
  })

  it('heads the list with how many bookmarks the filter shows', async () => {
    renderPage()
    expect(
      await screen.findByRole('heading', { level: 1, name: '2 bookmarks' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))
    expect(screen.getByRole('heading', { level: 1, name: '1 to read' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))
    expect(screen.getByRole('heading', { level: 1, name: '1 read' })).toBeInTheDocument()
  })

  it('says one bookmark, not one bookmarks', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue([unreadBookmark])
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: '1 bookmark' })).toBeInTheDocument()
  })

  it('heads the list with Bookmarks while it loads or after it fails to load', async () => {
    vi.mocked(api.listBookmarks).mockRejectedValue(new Error('network error'))
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Bookmarks' })).toBeInTheDocument()
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Bookmarks' })).toBeInTheDocument()
  })

  it('shows every bookmark under the All filter, which is where the page starts', async () => {
    renderPage()

    expect(await screen.findByRole('link', { name: /Unread Site/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Read Site/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true')
  })

  it('hides read bookmarks under the Unread filter', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Unread Site/ })

    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))

    expect(screen.getByRole('link', { name: /Unread Site/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Read Site/ })).not.toBeInTheDocument()
  })

  it('hides unread bookmarks under the Read filter', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Unread Site/ })

    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))

    expect(screen.getByRole('link', { name: /Read Site/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Unread Site/ })).not.toBeInTheDocument()
  })

  it('filters the list it already holds, without refetching', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Unread Site/ })

    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))

    expect(api.listBookmarks).toHaveBeenCalledTimes(1)
  })

  it('tells the user the filter is empty rather than that they have no bookmarks', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue([readBookmark])
    renderPage()
    await screen.findByRole('link', { name: /Read Site/ })

    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))

    expect(screen.getByText('Nothing unread.')).toBeInTheDocument()
    expect(
      screen.queryByText('No bookmarks yet — paste a URL above to add one.')
    ).not.toBeInTheDocument()
  })

  it('says nothing is read yet under an empty Read filter', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue([unreadBookmark])
    renderPage()
    await screen.findByRole('link', { name: /Unread Site/ })

    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))

    expect(screen.getByText('Nothing read yet.')).toBeInTheDocument()
  })

  it('keeps the chosen filter across a list refresh', async () => {
    renderPage()
    await screen.findByRole('link', { name: /Unread Site/ })
    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))

    vi.mocked(api.createBookmark).mockResolvedValue(unreadBookmark)
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'https://example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('radio', { name: 'Read' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('link', { name: /Unread Site/ })).not.toBeInTheDocument()
  })
})

describe('BookmarksPage empty library under a filter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.listBookmarks).mockResolvedValue([])
  })

  it('keeps the add-a-bookmark prompt when the library itself is empty', async () => {
    renderPage()
    await screen.findByText('No bookmarks yet — paste a URL above to add one.')

    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))

    expect(screen.getByText('No bookmarks yet — paste a URL above to add one.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing unread.')).not.toBeInTheDocument()
  })

  it('keeps it under the Read filter too', async () => {
    renderPage()
    await screen.findByText('No bookmarks yet — paste a URL above to add one.')

    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))

    expect(screen.getByText('No bookmarks yet — paste a URL above to add one.')).toBeInTheDocument()
    expect(screen.queryByText('Nothing read yet.')).not.toBeInTheDocument()
  })
})

describe('BookmarksPage malformed list response', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renders the empty state when the API resolves with something that is not a list', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue({ oops: true } as unknown as Bookmark[])
    renderPage()

    expect(
      await screen.findByText('No bookmarks yet — paste a URL above to add one.')
    ).toBeInTheDocument()
  })

  it('still filters without throwing on a malformed list', async () => {
    vi.mocked(api.listBookmarks).mockResolvedValue({ oops: true } as unknown as Bookmark[])
    renderPage()
    await screen.findByText('No bookmarks yet — paste a URL above to add one.')

    fireEvent.click(screen.getByRole('radio', { name: 'Unread' }))

    expect(screen.getByText('No bookmarks yet — paste a URL above to add one.')).toBeInTheDocument()
  })
})
