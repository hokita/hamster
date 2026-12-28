import { useSyncExternalStore } from 'react'

const WIDE_QUERY = '(min-width: 1024px)'

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches
  )
}

export function useIsWide(): boolean {
  return useMediaQuery(WIDE_QUERY)
}
