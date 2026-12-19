import { useEffect } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../firebase', () => ({ auth: {} }))
vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api')
  return {
    ApiError: actual.ApiError,
    api: { getTtsUsage: vi.fn(), updateTtsSettings: vi.fn() },
  }
})

import { api, ApiError } from '../api'
import type { UsageSummary } from '../api'
import { UsageProvider } from './UsageContext'
import { useUsage } from './useUsage'
import type { UsageApi } from './useUsage'

const usage: UsageSummary = {
  month: '2026-12',
  limit: 1_000_000,
  usedChars: 412_380,
  okChars: 412_380,
  uncertainChars: 0,
  pendingChars: 0,
  remaining: 587_620,
  percent: 41,
  state: 'ok',
  syntheses: 120,
  failures: 0,
  cacheHits: 3,
  chars: { en: 300_000, ja: 112_380 },
  resetsAt: '2027-01-01T08:00:00.000Z',
  hardStop: true,
  allowPaid: false,
}

let current: UsageApi
function Probe({ onReady }: { onReady: (value: UsageApi) => void }) {
  const value = useUsage()
  useEffect(() => onReady(value))
  return <span data-testid="state">{value.enabled ? `on ${value.usage?.percent}` : 'off'}</span>
}

function renderUsage() {
  return render(
    <UsageProvider>
      <Probe
        onReady={(value) => {
          current = value
        }}
      />
    </UsageProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getTtsUsage).mockResolvedValue(usage)
  vi.mocked(api.updateTtsSettings).mockResolvedValue({ ...usage, hardStop: false })
})

describe('UsageProvider', () => {
  it('loads the usage on mount', async () => {
    renderUsage()
    expect(await screen.findByText('on 41')).toBeInTheDocument()
  })

  it('is off when read-aloud is disabled on the server', async () => {
    vi.mocked(api.getTtsUsage).mockRejectedValue(new ApiError(503, 'audio_disabled'))
    renderUsage()
    await waitFor(() => expect(api.getTtsUsage).toHaveBeenCalled())
    expect(screen.getByTestId('state')).toHaveTextContent('off')
    expect(current.usage).toBeNull()
  })

  it('applies the usage from an audio response without another request', async () => {
    renderUsage()
    await screen.findByText('on 41')
    act(() => current.apply({ ...usage, percent: 42 }))
    expect(screen.getByText('on 42')).toBeInTheDocument()
    expect(api.getTtsUsage).toHaveBeenCalledTimes(1)
  })

  it('changes the hard stop through the settings api', async () => {
    renderUsage()
    await screen.findByText('on 41')
    await act(() => current.setHardStop(false))
    expect(api.updateTtsSettings).toHaveBeenCalledWith({ hardStop: false })
    expect(current.usage?.hardStop).toBe(false)
  })

  it('allows paid audio for this month', async () => {
    renderUsage()
    await screen.findByText('on 41')
    await act(() => current.allowPaidThisMonth())
    expect(api.updateTtsSettings).toHaveBeenCalledWith({ allowPaidThisMonth: true })
  })

  it('refreshes when the page becomes visible again', async () => {
    renderUsage()
    await screen.findByText('on 41')
    vi.mocked(api.getTtsUsage).mockResolvedValue({ ...usage, percent: 50 })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByText('on 50')).toBeInTheDocument()
  })
})
