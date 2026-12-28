import { useCallback, useEffect, useRef } from 'react'

export function useLatestCallback(callback: (() => void) | undefined): () => void {
  const latest = useRef(callback)
  useEffect(() => {
    latest.current = callback
  })
  return useCallback(() => latest.current?.(), [])
}
