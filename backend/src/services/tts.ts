import { TextToSpeechClient } from '@google-cloud/text-to-speech'
import { chunkForTts } from './speechText'
import { billableChars } from './ttsUsageRules'

export type SpeechLang = 'en' | 'ja'

export const VOICES: Record<SpeechLang, { languageCode: string; name: string }> = {
  en: { languageCode: 'en-US', name: 'en-US-Chirp3-HD-Kore' },
  ja: { languageCode: 'ja-JP', name: 'ja-JP-Chirp3-HD-Kore' },
}

export const TTS_CHUNK_BYTES = 1500
export const TTS_CONCURRENCY = 4
export const TTS_TIMEOUT_MS = 90_000

export interface TtsRequest {
  input: { text: string }
  voice: { languageCode: string; name: string }
  audioConfig: { audioEncoding: 'MP3' }
}

export interface TtsCallOptions {
  timeout: number
  retry: null
}

export interface TtsClient {
  synthesizeSpeech(
    request: TtsRequest,
    options: TtsCallOptions
  ): Promise<[{ audioContent?: Uint8Array | string | null }, ...unknown[]]>
}

export interface SentChars {
  okChars: number
  uncertainChars: number
  rejectedChars: number
}

export class SynthesisError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly sent: SentChars,
    cause?: unknown
  ) {
    super(message, { cause })
    this.name = 'SynthesisError'
  }
}

export interface SynthesisResult {
  mp3: Buffer
  durationSec: number
  chars: number
}

export interface Synthesizer {
  synthesize(text: string, lang: SpeechLang): Promise<SynthesisResult>
}

const GRPC_CODE_NAMES: Record<number, string> = {
  1: 'CANCELLED',
  2: 'UNKNOWN',
  3: 'INVALID_ARGUMENT',
  4: 'DEADLINE_EXCEEDED',
  5: 'NOT_FOUND',
  7: 'PERMISSION_DENIED',
  8: 'RESOURCE_EXHAUSTED',
  9: 'FAILED_PRECONDITION',
  13: 'INTERNAL',
  14: 'UNAVAILABLE',
  16: 'UNAUTHENTICATED',
}

const REJECTED_CODES = new Set([
  'INVALID_ARGUMENT',
  'PERMISSION_DENIED',
  'RESOURCE_EXHAUSTED',
  'FAILED_PRECONDITION',
  'UNAUTHENTICATED',
])

class ChunkFailure extends Error {
  constructor(
    readonly code: string,
    cause: unknown
  ) {
    super(code, { cause })
  }
}

function errorCode(error: unknown): string {
  if (error instanceof ChunkFailure) return error.code
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'number') return GRPC_CODE_NAMES[code] ?? 'UNKNOWN'
  return 'UNKNOWN'
}

export function isRejectedCode(code: string): boolean {
  return REJECTED_CODES.has(code)
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ChunkFailure('TIMEOUT', null)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

function audioBuffer(content: Uint8Array | string | null | undefined): Buffer {
  if (content === null || content === undefined || content.length === 0) {
    throw new ChunkFailure('EMPTY_AUDIO', null)
  }
  return typeof content === 'string' ? Buffer.from(content, 'base64') : Buffer.from(content)
}

const MPEG1_LAYER3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const MPEG2_LAYER3_KBPS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]

function firstFrameOffset(mp3: Buffer): number {
  if (mp3.length >= 10 && mp3.toString('latin1', 0, 3) === 'ID3') {
    const size =
      ((mp3[6] & 0x7f) << 21) | ((mp3[7] & 0x7f) << 14) | ((mp3[8] & 0x7f) << 7) | (mp3[9] & 0x7f)
    return 10 + size
  }
  return 0
}

export function mp3DurationSec(mp3: Buffer): number {
  const offset = firstFrameOffset(mp3)
  if (mp3.length < offset + 4 || mp3[offset] !== 0xff || (mp3[offset + 1] & 0xe0) !== 0xe0) {
    throw new Error('no MP3 frame header found')
  }
  const version = (mp3[offset + 1] >> 3) & 0x03
  const layer = (mp3[offset + 1] >> 1) & 0x03
  const bitrateIndex = mp3[offset + 2] >> 4
  if (layer !== 0x01 || version === 0x01) throw new Error('not an MPEG Layer III stream')
  const table = version === 0x03 ? MPEG1_LAYER3_KBPS : MPEG2_LAYER3_KBPS
  const kbps = table[bitrateIndex]
  if (!kbps) throw new Error('unsupported MP3 bitrate')
  return ((mp3.length - offset) * 8) / (kbps * 1000)
}

export function createCloudTtsSynthesizer(
  client: TtsClient = new TextToSpeechClient()
): Synthesizer {
  async function sendChunk(text: string, lang: SpeechLang): Promise<Buffer> {
    const request: TtsRequest = {
      input: { text },
      voice: VOICES[lang],
      audioConfig: { audioEncoding: 'MP3' },
    }
    const [response] = await withTimeout(
      client.synthesizeSpeech(request, { timeout: TTS_TIMEOUT_MS, retry: null }),
      TTS_TIMEOUT_MS
    )
    return audioBuffer(response.audioContent)
  }

  return {
    async synthesize(text, lang) {
      const chunks = chunkForTts(text, TTS_CHUNK_BYTES)
      const audio: Buffer[] = []
      const sent: SentChars = { okChars: 0, uncertainChars: 0, rejectedChars: 0 }
      const state: { failure: { code: string; error: unknown } | null; next: number } = {
        failure: null,
        next: 0,
      }

      async function worker(): Promise<void> {
        while (state.failure === null && state.next < chunks.length) {
          const index = state.next++
          const chars = billableChars(chunks[index])
          try {
            audio[index] = await sendChunk(chunks[index], lang)
            sent.okChars += chars
          } catch (error) {
            const code = errorCode(error)
            if (isRejectedCode(code)) sent.rejectedChars += chars
            else sent.uncertainChars += chars
            state.failure ??= { code, error }
          }
        }
      }

      const workers = Math.min(TTS_CONCURRENCY, chunks.length)
      await Promise.all(Array.from({ length: workers }, () => worker()))
      if (state.failure !== null) {
        const { code, error } = state.failure
        throw new SynthesisError(`speech synthesis failed: ${code}`, code, sent, error)
      }
      const mp3 = Buffer.concat(audio)
      return { mp3, durationSec: mp3DurationSec(mp3), chars: sent.okChars }
    },
  }
}
