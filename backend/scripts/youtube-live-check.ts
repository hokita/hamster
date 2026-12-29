import { checkVideo } from '../src/services/youtubeDataApi'
import {
  watchVideo,
  VIDEO_TIMEOUT_MS,
  VIDEO_MAX_OUTPUT_TOKENS,
} from '../src/services/videoSummarizer'
import { summarizeShort } from '../src/services/shortSummarizer'
import { parseLiveCheckArgs } from './compareOptions'

const MEDIA_RESOLUTION = 'MEDIA_RESOLUTION_LOW'
const END_OFFSET = '3600s'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function main(): Promise<void> {
  const options = parseLiveCheckArgs(process.argv.slice(2))
  for (const name of ['GEMINI_API_KEY', 'YOUTUBE_API_KEY']) {
    if (!process.env[name]) fail(`${name} is not set`)
  }

  const check = await checkVideo(options.videoId)
  console.log('Data API check')
  console.log('  kind:', check.kind)
  if (check.kind !== 'ok') {
    console.log('  result:', JSON.stringify(check))
    fail('checkVideo did not return ok; not calling watchVideo')
  }
  console.log('  durationSeconds:', check.durationSeconds)
  console.log('  title:', check.title)

  console.log('Request shape')
  console.log('  videoId:', options.videoId)
  console.log('  model:', options.model)
  console.log('  mediaProcessing:', options.mediaProcessing ?? 'not set')
  console.log('  mediaResolution:', MEDIA_RESOLUTION)
  console.log('  endOffset:', END_OFFSET)
  console.log('  maxOutputTokens:', VIDEO_MAX_OUTPUT_TOKENS)
  console.log('  timeoutMs:', VIDEO_TIMEOUT_MS)

  const result = await watchVideo(options.videoId, check.title ?? '', check.durationSeconds, {
    model: options.model,
    mediaProcessing: options.mediaProcessing,
  })
  console.log('Result')
  console.log('  latencyMs:', result.latencyMs)
  console.log('  finishReason:', result.finishReason)
  for (const [name, count] of Object.entries(result.usage)) console.log(`  ${name}:`, count)
  console.log('  transcript chars:', result.transcript.length)
  console.log('  transcript first 300 chars:', result.transcript.slice(0, 300))
  console.log('Summary')
  console.log(result.summary)

  const short = await summarizeShort(check.title ?? '', result.summary)
  console.log('Short summary')
  console.log(short)
}

main().catch((err) => {
  console.error('Failed:', err instanceof Error ? err.name : 'unknown error')
  console.error(err instanceof Error ? err.message : 'non-error thrown')
  process.exit(1)
})
