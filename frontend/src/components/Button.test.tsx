import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Button from './Button'
import ChipButton from './ChipButton'

describe('Button', () => {
  it('never submits the form it sits in unless asked to', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    const onClick = vi.fn()
    render(
      <form onSubmit={onSubmit}>
        <Button onClick={onClick}>Retry</Button>
      </form>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(onClick).toHaveBeenCalledOnce()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits the form when it is the submit button', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Add bookmark</Button>
      </form>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add bookmark' }))

    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('does nothing while disabled', () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Ask
      </Button>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))

    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('ChipButton', () => {
  it('tells assistive tech whether it is the chosen option', () => {
    render(
      <>
        <ChipButton pressed onClick={() => undefined}>
          All
        </ChipButton>
        <ChipButton pressed={false} onClick={() => undefined}>
          Unread
        </ChipButton>
      </>
    )

    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Unread' })).toHaveAttribute('aria-pressed', 'false')
  })
})
