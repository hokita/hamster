import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import DeleteConfirmation from './DeleteConfirmation'

function renderConfirmation(props: Partial<React.ComponentProps<typeof DeleteConfirmation>> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <DeleteConfirmation label="Example Site" onConfirm={onConfirm} onCancel={onCancel} {...props} />
  )
  return { onConfirm, onCancel }
}

describe('DeleteConfirmation', () => {
  it('asks in words before deleting', () => {
    renderConfirmation()
    expect(screen.getByText('Delete this bookmark?')).toBeInTheDocument()
  })

  it('deletes once the confirmation is clicked', () => {
    const { onConfirm } = renderConfirmation()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deleting Example Site' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('backs out on cancel without deleting', () => {
    const { onConfirm, onCancel } = renderConfirmation()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel deleting Example Site' }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('puts focus on Cancel, so a stray Enter does not delete', () => {
    renderConfirmation()
    expect(screen.getByRole('button', { name: 'Cancel deleting Example Site' })).toHaveFocus()
  })

  it('shows a busy indicator instead of the buttons while the delete is in flight', () => {
    renderConfirmation({ isDeleting: true })
    expect(screen.getByRole('status', { name: 'Deleting Example Site' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Confirm deleting Example Site' })
    ).not.toBeInTheDocument()
  })
})
