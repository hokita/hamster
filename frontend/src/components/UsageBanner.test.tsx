import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import UsageBanner from './UsageBanner'
import { baseUsage, fakeUsageApi } from './usageTestKit'
import { UsageContext } from '../usage/useUsage'
import type { UsageSummary } from '../api'

vi.mock('../usage/format', async () => {
  const actual = await vi.importActual<typeof import('../usage/format')>('../usage/format')
  return { ...actual, viewerTimeZone: () => 'Asia/Tokyo' }
})

function renderBanner(usage: UsageSummary | null) {
  return render(
    <UsageContext.Provider value={fakeUsageApi(usage)}>
      <UsageBanner />
    </UsageContext.Provider>
  )
}

describe('UsageBanner', () => {
  it('renders nothing below 80 % or when read-aloud is off', () => {
    const { container, unmount } = renderBanner(baseUsage)
    expect(container).toBeEmptyDOMElement()
    unmount()
    expect(renderBanner(null).container).toBeEmptyDOMElement()
  })

  it('warns from 80 % with the summaries left', () => {
    renderBanner({ ...baseUsage, state: 'warn', percent: 84, remaining: 158_800 })
    expect(screen.getByRole('status')).toHaveTextContent(
      "Read-aloud: 84 % of this month's free characters used, about 45 summaries left. New audio stops at 100 %."
    )
  })

  it('says new audio is paused at the limit', () => {
    renderBanner({ ...baseUsage, state: 'over', percent: 100, remaining: 0 })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Free read-aloud limit reached. Saved audio still plays; new audio is paused until Jan 1, 17:00 JST (00:00 PT).'
    )
  })

  it('says paid audio is on when allowed over the limit', () => {
    renderBanner({ ...baseUsage, state: 'over', percent: 103, remaining: 0, allowPaid: true })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Free read-aloud limit reached. Paid audio is allowed until Jan 1.'
    )
  })
})
