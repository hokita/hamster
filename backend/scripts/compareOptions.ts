import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { MediaProcessing } from '@google/genai'
import { VIDEO_MODEL } from '../src/services/videoSummarizer'

const DEFAULT_VIDEO_ID = 'O_zcc6Xl12g'
const DEFAULT_OUT_ROOT = join(__dirname, '..', 'compare-output')

const PROCESSING_MODES = {
  static: MediaProcessing.STATIC,
  agentic: MediaProcessing.AGENTIC,
  auto: MediaProcessing.AUTO,
} as const

export interface LiveCheckOptions {
  model: string
  videoId: string
  mediaProcessing?: MediaProcessing
}

export interface ArticleCompareOptions {
  model: string
  outDir: string
}

function isProcessingMode(value: string): value is keyof typeof PROCESSING_MODES {
  return Object.hasOwn(PROCESSING_MODES, value)
}

function parseProcessing(value: string | undefined): MediaProcessing | undefined {
  if (value === undefined) return undefined
  if (!isProcessingMode(value)) {
    throw new Error(`--processing must be one of ${Object.keys(PROCESSING_MODES).join(', ')}`)
  }
  return PROCESSING_MODES[value]
}

export function parseLiveCheckArgs(argv: string[]): LiveCheckOptions {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: {
      model: { type: 'string', default: VIDEO_MODEL },
      video: { type: 'string', default: DEFAULT_VIDEO_ID },
      processing: { type: 'string' },
    },
  })
  return {
    model: values.model,
    videoId: values.video,
    mediaProcessing: parseProcessing(values.processing),
  }
}

export function parseArticleCompareArgs(argv: string[]): ArticleCompareOptions {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: { model: { type: 'string' }, out: { type: 'string' } },
  })
  if (!values.model) throw new Error('--model is required')
  return { model: values.model, outDir: values.out ?? join(DEFAULT_OUT_ROOT, values.model) }
}
