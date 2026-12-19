import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UsageChip from './UsageChip'
import { baseUsage, fakeUsageApi } from './usageTestKit'
import { UsageContext } from '../usage/useUsage'
import type { UsageSummary } from '../api'

vi.mock('../usage/format', async () => {
  const actual = await vi.importActual<typeof import('../usage/format')>('../usage/format')
  return { ...actual, viewerTimeZone: () => 'Asia/Tokyo' }
})

function renderChip(usage: UsageSummary | null = baseUsage) {
  const value = fakeUsageApi(usage)
  render(
    <UsageContext.Provider value={value}>
      <button>outside</button>
      <UsageChip />
    </UsageContext.Provider>
  )
  return value
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('UsageChip', () => {
  it('shows the percent with an accessible name', () => {
    renderChip()
    const chip = screen.getByRole('button', { name: 'Read-aloud usage 41 percent' })
    expect(chip).toHaveTextContent('41%')
    expect(chip).toHaveAttribute('data-state', 'ok')
    expect(chip.className).toContain('border-gray-300')
  })

  it('is amber from 80 % and red at 100 %', () => {
    const { unmount } = render(
      <UsageContext.Provider value={fakeUsageApi({ ...baseUsage, percent: 84, state: 'warn' })}>
        <UsageChip />
      </UsageContext.Provider>
    )
    expect(screen.getByRole('button', { name: /Read-aloud usage/ }).className).toContain('amber')
    unmount()
    render(
      <UsageContext.Provider value={fakeUsageApi({ ...baseUsage, percent: 100, state: 'over' })}>
        <UsageChip />
      </UsageContext.Provider>
    )
    expect(screen.getByRole('button', { name: /Read-aloud usage/ }).className).toContain('red')
  })

  it('is hidden when read-aloud is off', () => {
    renderChip(null)
    expect(screen.queryByRole('button', { name: /Read-aloud usage/ })).not.toBeInTheDocument()
  })

  it('opens the usage sheet with the month details', () => {
    renderChip()
    fireEvent.click(screen.getByRole('button', { name: /Read-aloud usage/ }))
    const sheet = screen.getByRole('dialog', { name: 'Read-aloud usage' })
    expect(sheet).toHaveTextContent('December · Chirp 3 HD')
    expect(sheet).toHaveTextContent('412,380 / 1,000,000 chars')
    expect(sheet).toHaveTextContent('587,620 free left ≈ 168 EN summaries')
    expect(sheet).toHaveTextContent('Syntheses118 (EN 300,000 · JA 112,380 chars)')
    expect(sheet).toHaveTextContent('Failed / timed out2 · 10,000 chars (counted)')
    expect(sheet).toHaveTextContent('Played from saved audio37 (no charge)')
    expect(sheet).toHaveTextContent('Jan 1, 17:00 JST (00:00 PT)')
  })

  it('toggles the hard stop', () => {
    const value = renderChip()
    fireEvent.click(screen.getByRole('button', { name: /Read-aloud usage/ }))
    const toggle = screen.getByRole('switch', { name: 'Stop new audio at the free limit' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    expect(value.setHardStop).toHaveBeenCalledWith(false)
  })

  it('closes on Escape and returns focus to the chip', () => {
    renderChip()
    const chip = screen.getByRole('button', { name: /Read-aloud usage/ })
    fireEvent.click(chip)
    const sheet = screen.getByRole('dialog')
    expect(sheet).toContainElement(document.activeElement as HTMLElement)
    fireEvent.keyDown(sheet, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(chip).toHaveFocus()
  })

  it('keeps focus inside the sheet', () => {
    renderChip()
    fireEvent.click(screen.getByRole('button', { name: /Read-aloud usage/ }))
    const sheet = screen.getByRole('dialog')
    const focusable = sheet.querySelectorAll<HTMLElement>('button')
    const last = focusable[focusable.length - 1]
    last.focus()
    fireEvent.keyDown(sheet, { key: 'Tab' })
    expect(focusable[0]).toHaveFocus()
    fireEvent.keyDown(sheet, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
  })

  it('tells when paid audio is allowed', () => {
    renderChip({ ...baseUsage, state: 'over', percent: 100, allowPaid: true })
    fireEvent.click(screen.getByRole('button', { name: /Read-aloud usage/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Paid audio is allowed until Jan 1.')
  })
})
