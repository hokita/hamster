import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockSignInWithPopup } = vi.hoisted(() => ({
  mockSignInWithPopup: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: vi.fn(),
  signInWithPopup: mockSignInWithPopup,
}))
vi.mock('../firebase', () => ({ auth: {} }))

import LoginPage from './LoginPage'

describe('LoginPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('signs in with the Google popup', async () => {
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    await waitFor(() => expect(mockSignInWithPopup).toHaveBeenCalled())
  })

  it('shows an error message when sign-in fails', async () => {
    mockSignInWithPopup.mockRejectedValue(new Error('popup blocked'))
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    expect(await screen.findByText('Sign-in failed.')).toBeInTheDocument()
  })
})
