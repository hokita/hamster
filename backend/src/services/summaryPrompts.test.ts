import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { requests, classifyAs, shortReplies } = vi.hoisted(() => ({
  requests: [] as { systemInstruction: string }[],
  classifyAs: vi.fn<(text: string) => string>(),
  shortReplies: [] as string[],
}))

const CAPTURED = 'request captured'

vi.mock('@google/genai', async () => {
  const actual = await vi.importActual<typeof import('@google/genai')>('@google/genai')
  type Request = { contents: unknown; config: { systemInstruction: string } }
  return {
    ...actual,
    GoogleGenAI: class {
      models = {
        generateContent: async ({ contents, config }: Request) => {
          if (config.systemInstruction.startsWith('Identify the main language')) {
            const { text } = JSON.parse(String(contents))
            return { text: classifyAs(text) }
          }
          requests.push({ systemInstruction: config.systemInstruction })
          const reply = shortReplies.shift()
          if (reply === undefined) throw new Error(CAPTURED)
          return { text: reply }
        },
        generateContentStream: async ({ config }: Request) => {
          requests.push({ systemInstruction: config.systemInstruction })
          throw new Error(CAPTURED)
        },
      }
    },
  }
})

import { summarize } from './summarizer'
import { summarizeShort } from './shortSummarizer'
import { watchVideo } from './videoSummarizer'
import { translate } from './translator'

const JAPANESE_TEXT = /[\u3040-\u30ff]/u

beforeEach(() => {
  requests.length = 0
  shortReplies.length = 0
  vi.stubEnv('GEMINI_API_KEY', 'test-key')
  classifyAs.mockImplementation((text) => (JAPANESE_TEXT.test(text) ? 'JAPANESE' : 'ENGLISH'))
})
afterEach(() => vi.unstubAllEnvs())

async function capture(call: () => Promise<unknown>): Promise<string[]> {
  await expect(call()).rejects.toThrow(CAPTURED)
  return requests.map((request) => request.systemInstruction)
}

const PROMPTS = {
  'article-summary': () => capture(() => summarize('Title', 'Body')),
  'transcript-summary': () => capture(() => summarize('Title', 'Transcript', 'video')),
  'youtube-summary': () => capture(() => watchVideo('O_zcc6Xl12g', 'Title', 600)),
  'short-summary-english': () => capture(() => summarizeShort('Title', 'English summary.')),
  'short-summary-japanese': () => capture(() => summarizeShort('Title', '日本語の要約です。')),
  'short-summary-retry': () => {
    shortReplies.push('日本語の文です。')
    return capture(() => summarizeShort('Title', 'English summary.'))
  },
  'translation-to-japanese': () => capture(() => translate('## Heading\n\n- point')),
}

describe('system prompts sent to Gemini', () => {
  for (const [name, collect] of Object.entries(PROMPTS)) {
    it(`pins the ${name} prompt`, async () => {
      const prompts = await collect()
      await expect(prompts.join('\n\n=== next request ===\n\n')).toMatchFileSnapshot(
        `__prompts__/${name}.txt`
      )
    })
  }
})
