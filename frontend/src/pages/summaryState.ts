import type { VideoSummaryState } from '../api'
import {
  GENERIC_SUMMARY_FAILURE_MESSAGE,
  VIDEO_SUMMARY_RUNNING_MESSAGE,
  videoSummaryMessage,
} from '../videoSummaryMessages'

export interface SummaryFacts {
  isGenerating: boolean
  generateFailed: boolean
  generateFailureCode: string | undefined
  videoState: VideoSummaryState | undefined
  videoRunning: boolean
}

export interface SummaryNotice {
  message: string
  failed: boolean
  running: boolean
  offersButton: boolean
}

const NO_SUMMARY: SummaryNotice = {
  message: 'No summary yet.',
  failed: false,
  running: false,
  offersButton: true,
}

const VIDEO_RUNNING: SummaryNotice = {
  message: VIDEO_SUMMARY_RUNNING_MESSAGE,
  failed: false,
  running: true,
  offersButton: true,
}

export function describeEmptyState(facts: SummaryFacts): SummaryNotice {
  const { isGenerating, generateFailed, generateFailureCode, videoState, videoRunning } = facts
  const failed = (code: string | undefined): SummaryNotice => ({
    message: videoSummaryMessage(code),
    failed: true,
    running: false,
    offersButton: code !== 'video_too_long',
  })
  if (isGenerating) return NO_SUMMARY
  if (generateFailed && generateFailureCode !== undefined) return failed(generateFailureCode)
  if (videoState && !videoRunning) return failed(videoState.code)
  if (videoRunning) return VIDEO_RUNNING
  if (generateFailed) return failed(undefined)
  return NO_SUMMARY
}

export function describeRegenerateState(facts: SummaryFacts): SummaryNotice | null {
  const { isGenerating, generateFailed, generateFailureCode, videoState, videoRunning } = facts
  const failed = (code: string | undefined): SummaryNotice =>
    code !== undefined && videoSummaryMessage(code) !== GENERIC_SUMMARY_FAILURE_MESSAGE
      ? {
          message: `${videoSummaryMessage(code)} The summary above is unchanged.`,
          failed: true,
          running: false,
          offersButton: code !== 'video_too_long',
        }
      : {
          message: "Couldn't regenerate the summary — the one above is unchanged.",
          failed: true,
          running: false,
          offersButton: true,
        }
  if (isGenerating) return null
  if (
    generateFailed &&
    generateFailureCode !== undefined &&
    videoSummaryMessage(generateFailureCode) !== GENERIC_SUMMARY_FAILURE_MESSAGE
  ) {
    return failed(generateFailureCode)
  }
  if (videoRunning) return VIDEO_RUNNING
  if (videoState) return failed(videoState.code)
  if (generateFailed) return failed(undefined)
  return null
}
