import { describe, it, expect, vi } from 'vitest'
import {
  CHAT_QUESTIONS,
  COMPARE_ARTICLES,
  compareArticle,
  type CompareDeps,
} from './compareArticles'

function fakeDeps(overrides: Partial<CompareDeps> = {}): CompareDeps {
  return {
    fetchText: vi.fn(async () => 'Article body'),
    fetchTitle: vi.fn(async () => 'Article title'),
    summarize: vi.fn(async () => 'An English summary.'),
    translate: vi.fn(async () => '日本語の要約。'),
    answer: vi.fn(async (_title, _text, question) => `Answer to ${question}`),
    ...overrides,
  }
}

describe('COMPARE_ARTICLES', () => {
  it('lists 10 distinct public https URLs', () => {
    expect(COMPARE_ARTICLES).toHaveLength(10)
    expect(new Set(COMPARE_ARTICLES).size).toBe(10)
    for (const url of COMPARE_ARTICLES) expect(new URL(url).protocol).toBe('https:')
  })

  it('includes Japanese articles, so the no-translation path is compared too', () => {
    expect(COMPARE_ARTICLES.some((url) => new URL(url).hostname === 'ja.wikipedia.org')).toBe(true)
  })
})

describe('compareArticle', () => {
  it('runs summary, translation and every chat question on the given model', async () => {
    const deps = fakeDeps()
    const result = await compareArticle('https://example.com/a', 'gemini-helium', deps)

    expect(deps.summarize).toHaveBeenCalledWith('Article title', 'Article body', 'gemini-helium')
    expect(deps.translate).toHaveBeenCalledWith('An English summary.', 'gemini-helium')
    expect(deps.answer).toHaveBeenCalledTimes(CHAT_QUESTIONS.length)
    for (const question of CHAT_QUESTIONS) {
      expect(deps.answer).toHaveBeenCalledWith(
        'Article title',
        'Article body',
        question,
        'gemini-helium'
      )
    }
    expect(result).toEqual({
      status: 'ok',
      url: 'https://example.com/a',
      title: 'Article title',
      summary: 'An English summary.',
      translation: '日本語の要約。',
      answers: CHAT_QUESTIONS.map((question) => ({ question, answer: `Answer to ${question}` })),
    })
  })

  it('skips translation for a Japanese summary, as production does', async () => {
    const deps = fakeDeps({ summarize: vi.fn(async () => 'この記事は日本語で要約されています。') })
    const result = await compareArticle('https://example.com/a', 'm', deps)
    expect(deps.translate).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'ok', translation: null })
  })

  it('falls back to the URL when the page has no title', async () => {
    const deps = fakeDeps({ fetchTitle: vi.fn(async () => null) })
    await compareArticle('https://example.com/a', 'm', deps)
    expect(deps.summarize).toHaveBeenCalledWith('https://example.com/a', 'Article body', 'm')
  })

  it('records an unreadable page as failed without calling the model', async () => {
    const deps = fakeDeps({ fetchText: vi.fn(async () => null) })
    await expect(compareArticle('https://example.com/a', 'm', deps)).resolves.toEqual({
      status: 'failed',
      url: 'https://example.com/a',
      reason: 'page text could not be fetched',
    })
    expect(deps.summarize).not.toHaveBeenCalled()
  })

  it('records a model error as failed', async () => {
    const deps = fakeDeps({
      summarize: vi.fn(async () => {
        throw new Error('gemini returned an empty summary')
      }),
    })
    await expect(compareArticle('https://example.com/a', 'm', deps)).resolves.toEqual({
      status: 'failed',
      url: 'https://example.com/a',
      reason: 'gemini returned an empty summary',
    })
  })
})
