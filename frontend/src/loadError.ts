export type LoadError = 'not-found' | 'failed'

export function loadErrorOf(error: unknown): LoadError {
  const status =
    error instanceof Error && 'status' in error && typeof error.status === 'number'
      ? error.status
      : undefined
  return status === 404 ? 'not-found' : 'failed'
}
