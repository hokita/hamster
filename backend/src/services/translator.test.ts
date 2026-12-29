import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { mockGenerateContent, mockClientOptions } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
  mockClientOptions: vi.fn(),
}))

vi.mock('@google/genai', async () => {
  const actual = await vi.importActual<typeof import('@google/genai')>('@google/genai')
  return {
    GoogleGenAI: class {
      constructor(options: unknown) {
        mockClientOptions(options)
      }
      models = { generateContent: mockGenerateContent }
    },
    ThinkingLevel: actual.ThinkingLevel,
  }
})

import { translate, isTranslatorConfigured, TranslatorUnavailableError } from './translator'

const originalKey = process.env.GEMINI_API_KEY

beforeEach(() => {
  vi.clearAllMocks()
  process.env.GEMINI_API_KEY = 'test-key'
})

afterEach(() => {
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY
  else process.env.GEMINI_API_KEY = originalKey
})

describe('isTranslatorConfigured', () => {
  it('is true only while GEMINI_API_KEY is set', () => {
    expect(isTranslatorConfigured()).toBe(true)
    delete process.env.GEMINI_API_KEY
    expect(isTranslatorConfigured()).toBe(false)
  })
})

describe('translate', () => {
  it('returns the translated text', async () => {
    mockGenerateContent.mockResolvedValue({ text: '## 要点\n- 一つ目' })
    await expect(translate('## Key points\n- The first one')).resolves.toBe('## 要点\n- 一つ目')
  })

  it('trims the surrounding whitespace the model sometimes emits', async () => {
    mockGenerateContent.mockResolvedValue({ text: '\n\n概要。\n' })
    await expect(translate('An overview.')).resolves.toBe('概要。')
  })

  it('calls the same pinned Flash model as the summarizer, with a bounded output budget', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.')
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-3.8-flash',
        config: expect.objectContaining({ maxOutputTokens: 16384 }),
      })
    )
  })

  it('asks for the lowest supported thinking, so the output budget funds the translation', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.')
    const config = mockGenerateContent.mock.calls[0][0].config
    expect(config.thinkingConfig).toEqual({ thinkingLevel: 'LOW' })
  })

  it('asks for Japanese, preserving the Markdown structure it was given', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.')
    const systemInstruction = mockGenerateContent.mock.calls[0][0].config
      .systemInstruction as string
    expect(systemInstruction).toContain('Japanese')
    expect(systemInstruction).toContain('"## " headings')
    expect(systemInstruction).toContain('**bold**')
    expect(systemInstruction).toContain('tables as tables')
  })

  it('asks for a translation rather than a summary of the summary', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.')
    const systemInstruction = mockGenerateContent.mock.calls[0][0].config
      .systemInstruction as string
    expect(systemInstruction).toContain('Do not summarize, shorten, or expand')
    expect(systemInstruction).toContain('nothing else')
  })

  it('keeps the rules out of contents, which carries only the untrusted summary', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('The summary text')
    const call = mockGenerateContent.mock.calls[0][0]
    const contents = call.contents as string
    expect(contents).toContain('The summary text')
    expect(contents).toMatch(/"""\s*The summary text\s*"""/)
    expect(contents).not.toContain('Do not summarize, shorten, or expand')
  })

  it('passes an AbortSignal via config.abortSignal so the SDK actually cancels the request', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.')
    const config = mockGenerateContent.mock.calls[0][0].config
    expect(config.abortSignal).toBeInstanceOf(AbortSignal)
  })

  it('throws TranslatorUnavailableError when the API key is not configured', async () => {
    delete process.env.GEMINI_API_KEY
    await expect(translate('A summary.')).rejects.toBeInstanceOf(TranslatorUnavailableError)
    expect(mockGenerateContent).not.toHaveBeenCalled()
  })

  it('throws when the API call fails', async () => {
    mockGenerateContent.mockRejectedValue(new Error('429 rate limited'))
    await expect(translate('A summary.')).rejects.toThrow()
  })

  it('throws when the response has no text', async () => {
    mockGenerateContent.mockResolvedValue({ text: '   ' })
    await expect(translate('A summary.')).rejects.toThrow()
  })

  it('throws when generation stopped early because it hit the token cap', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '途中で切れた訳',
      candidates: [{ finishReason: 'MAX_TOKENS' }],
    })
    await expect(translate('A summary.')).rejects.toThrow()
  })

  it('returns normally when the response has no candidates array at all', async () => {
    mockGenerateContent.mockResolvedValue({ text: '完全な訳。' })
    await expect(translate('A summary.')).resolves.toBe('完全な訳。')
  })

  it('builds its client pinned to API v1beta', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.')
    expect(mockClientOptions).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'test-key', apiVersion: 'v1beta' })
    )
  })

  it('calls the model it is given, for side-by-side comparison runs', async () => {
    mockGenerateContent.mockResolvedValue({ text: 'ok' })
    await translate('A summary.', 'gemini-helium')
    expect(mockGenerateContent.mock.calls[0][0].model).toBe('gemini-helium')
  })
})
