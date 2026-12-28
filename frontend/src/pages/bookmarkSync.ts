import type { ApiError, Bookmark, VideoSummaryState } from '../api'

export const VIDEO_RUNNING_STALE_MS = 660_000

export function isFreshRunning(state: VideoSummaryState | undefined, now: number): boolean {
  return state?.status === 'running' && now - Date.parse(state.updatedAt) < VIDEO_RUNNING_STALE_MS
}

function sameVideoState(a?: VideoSummaryState, b?: VideoSummaryState): boolean {
  if (!a || !b) return !a && !b
  return a.status === b.status && a.code === b.code && a.updatedAt === b.updatedAt
}

export function errorCode(error: unknown): string | undefined {
  const code = (error as Partial<ApiError> | null)?.code
  return typeof code === 'string' ? code : undefined
}

function sameLabels(a?: string[], b?: string[]): boolean {
  if (!a || !b) return !a && !b
  return a.length === b.length && a.every((label, index) => label === b[index])
}

export function pollAdvance(polled: Bookmark, shown: Bookmark, supersededSummary: string | null) {
  const summaryAdvanced = Boolean(
    polled.summary && polled.summary !== supersededSummary && polled.summary !== shown.summary
  )
  const labelsAdvanced = !sameLabels(polled.labels, shown.labels)
  const anyAdvanced =
    summaryAdvanced ||
    labelsAdvanced ||
    polled.isRead !== shown.isRead ||
    !sameVideoState(polled.videoSummaryState, shown.videoSummaryState) ||
    polled.summaryTranslation !== shown.summaryTranslation
  return { summaryAdvanced, labelsAdvanced, anyAdvanced }
}
