import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import LoadingStatus from './LoadingStatus'

describe('LoadingStatus', () => {
  it('announces what is loading as a status', () => {
    render(<LoadingStatus label="Loading bookmarks" />)
    expect(screen.getByRole('status', { name: 'Loading bookmarks' })).toBeInTheDocument()
  })

  it('keeps the spinner out of the accessibility tree', () => {
    render(<LoadingStatus label="Loading bookmark" />)
    expect(screen.getByRole('status').querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
