import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { setViewportWidth } from './mediaQueryTestKit'
import { useIsWide } from './useMediaQuery'

describe('useIsWide', () => {
  it('is true from 1024px and follows a resize across it', () => {
    setViewportWidth(1280)
    const { result } = renderHook(() => useIsWide())
    expect(result.current).toBe(true)

    act(() => setViewportWidth(1023))
    expect(result.current).toBe(false)

    act(() => setViewportWidth(1024))
    expect(result.current).toBe(true)
  })
})
