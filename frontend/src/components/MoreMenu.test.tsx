import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import MoreMenu from './MoreMenu'

function renderMenu(onRegenerate = vi.fn(), onDelete = vi.fn()) {
  render(
    <>
      <MoreMenu
        items={[
          { label: 'Regenerate', onSelect: onRegenerate },
          { label: 'Delete', onSelect: onDelete },
        ]}
      />
      <button>outside</button>
    </>
  )
  return { onRegenerate, onDelete }
}

const more = () => screen.getByRole('button', { name: 'More actions' })

describe('MoreMenu', () => {
  it('opens a menu of its items and focuses the first', () => {
    renderMenu()
    expect(more()).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(more())

    expect(more()).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getAllByRole('menuitem', { hidden: false }).map((item) => item.textContent)
    ).toEqual(['Regenerate', 'Delete'])
    expect(screen.getByRole('menuitem', { name: 'Regenerate' })).toHaveFocus()
  })

  it('runs the chosen item and closes, returning focus to More', () => {
    const { onDelete } = renderMenu()
    fireEvent.click(more())

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))

    expect(onDelete).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(more()).toHaveFocus()
  })

  it('moves between items with the arrow keys, wrapping at the ends', () => {
    renderMenu()
    fireEvent.click(more())
    const menu = screen.getByRole('menu')

    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Regenerate' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus()
  })

  it('closes on Escape and returns focus to More', () => {
    renderMenu()
    fireEvent.click(more())

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(more()).toHaveFocus()
  })

  it('closes when focus or a click goes elsewhere', () => {
    renderMenu()
    fireEvent.click(more())
    fireEvent.pointerDown(screen.getByRole('button', { name: 'outside' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(more())
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('skips a disabled item and ignores clicks on it', () => {
    const onRegenerate = vi.fn()
    render(
      <MoreMenu
        items={[
          { label: 'Regenerating…', onSelect: onRegenerate, disabled: true },
          { label: 'Delete', onSelect: vi.fn() },
        ]}
      />
    )
    fireEvent.click(more())

    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Regenerating…' }))
    expect(onRegenerate).not.toHaveBeenCalled()
  })
})
