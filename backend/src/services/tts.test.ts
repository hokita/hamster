import { afterEach, describe, expect, it, vi } from 'vitest'
import { silentMp3 } from '../testing/mp3'
import {
  createCloudTtsSynthesizer,
  mp3DurationSec,
  SynthesisError,
  TTS_TIMEOUT_MS,
  VOICES,
  type TtsClient,
  type TtsRequest,
} from './tts'

const FRAME_32K_1S = silentMp3(32, 1)

function grpcError(code: number, message = 'failed'): Error & { code: number } {
  return Object.assign(new Error(message), { code })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function recordingClient(respond: (req: TtsRequest, index: number) => Promise<Buffer>) {
  const calls: { request: TtsRequest; options: unknown }[] = []
  const client: TtsClient = {
    synthesizeSpeech: async (request, options) => {
      calls.push({ request, options })
      const audio = await respond(request, calls.length - 1)
      return [{ audioContent: audio }]
    },
  }
  return { client, calls }
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

afterEach(() => {
  vi.useRealTimers()
})

describe('mp3DurationSec', () => {
  it('reads 32 kbps frames', () => {
    expect(mp3DurationSec(silentMp3(32, 2))).toBeCloseTo(2, 1)
  })

  it('reads 64 kbps frames', () => {
    expect(mp3DurationSec(silentMp3(64, 3))).toBeCloseTo(3, 1)
  })

  it('skips an ID3 tag before the first frame', () => {
    const tag = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 10, ...Array(10).fill(0)])
    const mp3 = silentMp3(32, 1)
    expect(mp3DurationSec(Buffer.concat([tag, mp3]))).toBeCloseTo(mp3DurationSec(mp3), 3)
  })

  it('rejects data that is not mp3', () => {
    expect(() => mp3DurationSec(Buffer.from('not audio'))).toThrow()
  })
})

describe('createCloudTtsSynthesizer', () => {
  it('sends each chunk with the voice for its language and concatenates the mp3s', async () => {
    const { client, calls } = recordingClient(async () => FRAME_32K_1S)
    const out = await createCloudTtsSynthesizer(client).synthesize('あ'.repeat(1000), 'ja')
    expect(calls).toHaveLength(2)
    expect(calls[0].request).toMatchObject({
      voice: { languageCode: 'ja-JP', name: 'ja-JP-Chirp3-HD-Kore' },
      audioConfig: { audioEncoding: 'MP3' },
    })
    expect(out.mp3.length).toBe(FRAME_32K_1S.length * 2)
    expect(out.durationSec).toBeCloseTo(2, 0)
    expect(out.chars).toBe(1000)
  })

  it('uses the Kore voices', () => {
    expect(VOICES.en).toEqual({ languageCode: 'en-US', name: 'en-US-Chirp3-HD-Kore' })
    expect(VOICES.ja).toEqual({ languageCode: 'ja-JP', name: 'ja-JP-Chirp3-HD-Kore' })
  })

  it('sends plain text, a 90 second timeout and no client retries', async () => {
    const { client, calls } = recordingClient(async () => FRAME_32K_1S)
    await createCloudTtsSynthesizer(client).synthesize('Hi.', 'en')
    expect(calls[0].request.input).toEqual({ text: 'Hi.' })
    expect(calls[0].options).toEqual({ timeout: 90_000, retry: null })
  })

  it('splits text into chunks of at most 1,500 bytes', async () => {
    const { client, calls } = recordingClient(async () => FRAME_32K_1S)
    const text = 'これはテストの文です。'.repeat(100)
    await createCloudTtsSynthesizer(client).synthesize(text, 'ja')
    const sent = calls.map((c) => c.request.input.text)
    expect(sent.every((t) => Buffer.byteLength(t) <= 1500)).toBe(true)
    expect(sent.join('')).toBe(text)
  })

  it('keeps at most 4 requests in flight', async () => {
    let inFlight = 0
    let peak = 0
    const { client, calls } = recordingClient(async () => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await new Promise((r) => setTimeout(r, 1))
      inFlight--
      return FRAME_32K_1S
    })
    await createCloudTtsSynthesizer(client).synthesize('あ'.repeat(5000), 'ja')
    expect(calls).toHaveLength(10)
    expect(peak).toBe(4)
  })

  it('keeps chunk order when later chunks finish first', async () => {
    const pending = [deferred<Buffer>(), deferred<Buffer>()]
    const { client } = recordingClient((_, i) => pending[i].promise)
    const result = createCloudTtsSynthesizer(client).synthesize('あ'.repeat(1000), 'ja')
    await flush()
    const first = silentMp3(32, 1)
    const second = silentMp3(64, 1)
    pending[1].resolve(second)
    await flush()
    pending[0].resolve(first)
    expect((await result).mp3).toEqual(Buffer.concat([first, second]))
  })

  it('wraps client failures in SynthesisError', async () => {
    const { client } = recordingClient(async () => {
      throw new Error('boom')
    })
    await expect(createCloudTtsSynthesizer(client).synthesize('Hi.', 'en')).rejects.toBeInstanceOf(
      SynthesisError
    )
  })

  it('starts no new chunk after a failure and counts what was sent', async () => {
    const pending = Array.from({ length: 10 }, () => deferred<Buffer>())
    const { client, calls } = recordingClient((_, i) => pending[i].promise)
    const result = createCloudTtsSynthesizer(client).synthesize('あ'.repeat(5000), 'ja')
    const settled = result.catch((e: unknown) => e)
    await flush()
    expect(calls).toHaveLength(4)
    pending[1].reject(grpcError(14, 'unavailable'))
    await flush()
    pending[0].resolve(FRAME_32K_1S)
    pending[2].reject(grpcError(3, 'bad'))
    pending[3].resolve(FRAME_32K_1S)
    const error = await settled
    expect(calls).toHaveLength(4)
    expect(error).toBeInstanceOf(SynthesisError)
    const synthesisError = error as SynthesisError
    expect(synthesisError.code).toBe('UNAVAILABLE')
    expect(synthesisError.sent).toEqual({ okChars: 1000, uncertainChars: 500, rejectedChars: 500 })
  })

  it('counts a quota error as rejected', async () => {
    const { client } = recordingClient(async () => {
      throw grpcError(8, 'quota')
    })
    const error = await createCloudTtsSynthesizer(client)
      .synthesize('Hello there.', 'en')
      .catch((e: unknown) => e)
    expect(error).toMatchObject({
      code: 'RESOURCE_EXHAUSTED',
      sent: { okChars: 0, uncertainChars: 0, rejectedChars: 12 },
    })
  })

  it('counts a timed-out chunk as uncertain', async () => {
    vi.useFakeTimers()
    const { client } = recordingClient(() => new Promise<Buffer>(() => undefined))
    const result = createCloudTtsSynthesizer(client)
      .synthesize('Hello there.', 'en')
      .catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(TTS_TIMEOUT_MS)
    expect(await result).toMatchObject({
      code: 'TIMEOUT',
      sent: { okChars: 0, uncertainChars: 12, rejectedChars: 0 },
    })
  })

  it('fails when the response has no audio', async () => {
    const client: TtsClient = { synthesizeSpeech: async () => [{ audioContent: null }] }
    await expect(createCloudTtsSynthesizer(client).synthesize('Hi.', 'en')).rejects.toMatchObject({
      code: 'EMPTY_AUDIO',
    })
  })
})
