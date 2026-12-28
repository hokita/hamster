import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UsageMeter from './UsageMeter'
import { baseUsage, fakeUsageApi } from './usageTestKit'
import { UsageContext } from '../usage/useUsage'
import type { UsageSummary } from '../api'

vi.mock('../usage/format', async () => {
  const actual = await vi.importActual<typeof import('../usage/format')>('../usage/format')
  return { ...actual, viewerTimeZone: () => 'Asia/Tokyo' }
})

function renderMeter(usage: UsageSummary | null = baseUsage) {
  const value = fakeUsageApi(usage)
  render(
    <UsageContext.Provider value={value}>
      <button>outside</button>
      <UsageMeter />
    </UsageContext.Provider>
  )
  return value
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('UsageMeter', () => {
  it('names itself by what it shows: the share of free characters used', () => {
    renderMeter()
    const meter = screen.getByRole('button', { name: 'Read-aloud 41% used' })
    expect(meter).toHaveTextContent('41%')
    expect(meter).toHaveAttribute('data-state', 'ok')
  })

  it('marks the warning from 80 %', () => {
    renderMeter({ ...baseUsage, percent: 84, state: 'warn' })
    expect(screen.getByRole('button', { name: 'Read-aloud 84% used' })).toHaveAttribute(
      'data-state',
      'warn'
    )
  })

  it('says the limit is reached with the number, not only in red', () => {
    renderMeter({ ...baseUsage, percent: 100, state: 'over', remaining: 0 })
    const meter = screen.getByRole('button', { name: 'Read-aloud 100% used' })
    expect(meter).toHaveTextContent('100%')
    expect(meter).toHaveAttribute('data-state', 'over')
  })

  it('fills its bar to the share used, capped at the limit', () => {
    renderMeter({ ...baseUsage, percent: 112, state: 'over', remaining: 0 })
    expect(screen.getByTestId('usage-meter-fill')).toHaveStyle({ width: '100%' })
  })

  it('is hidden when read-aloud is off', () => {
    renderMeter(null)
    expect(screen.queryByRole('button', { name: /^Read-aloud/ })).not.toBeInTheDocument()
  })

  it('opens the usage sheet with the month details', () => {
    renderMeter()
    fireEvent.click(screen.getByRole('button', { name: /^Read-aloud/ }))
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
    const value = renderMeter()
    fireEvent.click(screen.getByRole('button', { name: /^Read-aloud/ }))
    const toggle = screen.getByRole('switch', { name: 'Stop new audio at the free limit' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    expect(value.setHardStop).toHaveBeenCalledWith(false)
  })

  it('closes on Escape and returns focus to the meter', () => {
    renderMeter()
    const meter = screen.getByRole('button', { name: /^Read-aloud/ })
    fireEvent.click(meter)
    const sheet = screen.getByRole('dialog')
    expect(sheet).toContainElement(document.activeElement as HTMLElement)
    fireEvent.keyDown(sheet, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(meter).toHaveFocus()
  })

  it('keeps focus inside the sheet', () => {
    renderMeter()
    fireEvent.click(screen.getByRole('button', { name: /^Read-aloud/ }))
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
    renderMeter({ ...baseUsage, state: 'over', percent: 100, allowPaid: true })
    fireEvent.click(screen.getByRole('button', { name: /^Read-aloud/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Paid audio is allowed until Jan 1.')
  })
})
