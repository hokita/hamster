import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../api', () => ({
  api: {
    listBookmarks: vi.fn(),
    createBookmark: vi.fn(),
    generateSummary: vi.fn(),
    setReadState: vi.fn(),
  },
}))
vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }))

import { api } from '../api'
import type { UsageSummary } from '../api'
import BookmarksPage from './BookmarksPage'
import { UsageContext } from '../usage/useUsage'
import { baseUsage, fakeUsageApi } from '../components/usageTestKit'

function renderPage(usage: UsageSummary) {
  return render(
    <MemoryRouter>
      <UsageContext.Provider value={fakeUsageApi(usage)}>
        <BookmarksPage />
      </UsageContext.Provider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listBookmarks).mockResolvedValue([])
})

describe('BookmarksPage top bar', () => {
  it('shows read-aloud usage as a meter in the top bar, with no banner above the add field', async () => {
    renderPage({ ...baseUsage, percent: 85, state: 'warn' })
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalled())

    expect(screen.getByRole('button', { name: 'Read-aloud 85% used' })).toBeInTheDocument()
    expect(screen.queryByText(/free characters used/)).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps the limit in the meter, not in a banner, once it is reached', async () => {
    renderPage({ ...baseUsage, percent: 100, state: 'over', remaining: 0 })
    await waitFor(() => expect(api.listBookmarks).toHaveBeenCalled())

    expect(screen.getByRole('button', { name: 'Read-aloud 100% used' })).toBeInTheDocument()
    expect(screen.queryByText(/Free read-aloud limit reached/)).not.toBeInTheDocument()
  })
})
