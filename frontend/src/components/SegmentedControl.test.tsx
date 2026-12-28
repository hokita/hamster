import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import SegmentedControl from './SegmentedControl'

type Choice = 'all' | 'unread' | 'read'

const OPTIONS: { value: Choice; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
]

function Harness() {
  const [value, setValue] = useState<Choice>('all')
  return <SegmentedControl label="Show" options={OPTIONS} value={value} onChange={setValue} />
}

describe('SegmentedControl', () => {
  it('is one radio group with the chosen option checked', () => {
    render(<Harness />)

    expect(screen.getByRole('radiogroup', { name: 'Show' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Unread' })).toHaveAttribute('aria-checked', 'false')
  })

  it('chooses an option on click', () => {
    render(<Harness />)

    fireEvent.click(screen.getByRole('radio', { name: 'Read' }))

    expect(screen.getByRole('radio', { name: 'Read' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'false')
  })

  it('is one tab stop: only the chosen option is in the tab order', () => {
    render(<Harness />)

    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('radio', { name: 'Unread' })).toHaveAttribute('tabindex', '-1')
  })

  it('moves the choice and focus with the arrow keys, wrapping at the ends', () => {
    render(<Harness />)
    const all = screen.getByRole('radio', { name: 'All' })
    all.focus()

    fireEvent.keyDown(all, { key: 'ArrowRight' })
    expect(screen.getByRole('radio', { name: 'Unread' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Unread' })).toHaveFocus()

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Unread' }), { key: 'ArrowLeft' })
    fireEvent.keyDown(screen.getByRole('radio', { name: 'All' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('radio', { name: 'Read' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Read' })).toHaveFocus()
  })
})
