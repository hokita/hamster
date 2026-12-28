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
  shortReplies.length = 0
  vi.stubEnv('GEMINI_API_KEY', 'test-key')
  classifyAs.mockImplementation((text) => (JAPANESE_TEXT.test(text) ? 'JAPANESE' : 'ENGLISH'))
})
afterEach(() => vi.unstubAllEnvs())

async function capture(call: () => Promise<unknown>): Promise<string[]> {
  requests.length = 0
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

const DETAILED = ['article-summary', 'transcript-summary', 'youtube-summary'] as const
const SHORT = ['short-summary-english', 'short-summary-japanese', 'short-summary-retry'] as const
const SPECIFIC_RULE_WINS = 'more specific, follow that rule instead'

describe('writing principles', () => {
  for (const name of DETAILED) {
    it(`puts them in the ${name} prompt`, async () => {
      const [prompt] = await PROMPTS[name]()
      expect(prompt).toContain('Lead with the main point')
      expect(prompt).toContain('opinion or advice,\n  say so in that sentence')
      expect(prompt).toContain('names, numbers, dates, versions, amounts, and results')
      expect(prompt).toContain('No filler and no hype')
      expect(prompt).toContain('no restating the title')
      expect(prompt).toContain('condition, caveat, and limitation')
      expect(prompt).toContain('say plainly when')
      expect(prompt).toContain('Do not speculate.')
      expect(prompt).toContain(SPECIFIC_RULE_WINS)
    })
  }

  it('names the subject of each detailed prompt', async () => {
    const [article] = await PROMPTS['article-summary']()
    const [video] = await PROMPTS['youtube-summary']()
    expect(article).toContain('Attribute opinions to the author')
    expect(video).toContain('Attribute opinions to the speaker')
    expect(article).toContain("the author's opinion or advice")
    expect(video).toContain("the speaker's opinion or advice")
    expect(article).toContain('name the author if the article does')
    expect(video).toContain('name the speaker if the video does')
  })

  for (const name of SHORT) {
    it(`puts them in every ${name} request`, async () => {
      const prompts = await PROMPTS[name]()
      for (const prompt of prompts) {
        expect(prompt).toContain('State the conclusion or result first')
        expect(prompt).toContain("If it is the author's opinion, say whose it is.")
        expect(prompt).toContain('a name, number, date, version, or result')
        expect(prompt).toContain('No filler or hype')
        expect(prompt).toContain('Return exactly one concise, complete sentence.')
        expect(prompt).toContain(SPECIFIC_RULE_WINS)
      }
    })
  }

  for (const name of DETAILED) {
    it(`says when the ${name} prompt may use a table and rules out diagrams`, async () => {
      const [prompt] = await PROMPTS[name]()
      expect(prompt).toContain('Use a table only when rows and columns read better than bullets')
      expect(prompt).toContain('steps that each carry the same details')
      expect(prompt).toContain('several figures for the same set of items')
      expect(prompt).toContain('Do not use a table for a single item')
      expect(prompt).toContain('never force one')
      expect(prompt).toContain('Write every table row starting and ending with "|"')
      expect(prompt).toContain('state its main finding in the text around it')
      expect(prompt).toContain('Never draw diagrams or ASCII art')
    })
  }

  for (const name of SHORT) {
    it(`keeps tables out of the ${name} prompt`, async () => {
      const prompts = await PROMPTS[name]()
      for (const prompt of prompts) expect(prompt).not.toContain('table')
    })
  }

  it('leaves the translation prompt to translate without rewriting', async () => {
    const [prompt] = await PROMPTS['translation-to-japanese']()
    expect(prompt).not.toContain('No filler')
    expect(prompt).toContain('Do not summarize, shorten, or expand the document.')
  })
})
