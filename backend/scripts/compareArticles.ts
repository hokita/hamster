import { textLanguage } from '../src/services/textLanguage'

export const COMPARE_ARTICLES = [
  'https://paulgraham.com/greatwork.html',
  'https://martinfowler.com/articles/microservices.html',
  'https://go.dev/blog/errors-are-values',
  'https://www.joelonsoftware.com/2000/08/09/the-joel-test-12-steps-to-better-code/',
  'https://blog.rust-lang.org/2015/05/15/Rust-1.0.html',
  'https://simonwillison.net/2024/Dec/31/llms-in-2024/',
  'https://danluu.com/cocktail-ideas/',
  'https://en.wikipedia.org/wiki/Golden_hamster',
  'https://ja.wikipedia.org/wiki/ゴールデンハムスター',
  'https://ja.wikipedia.org/wiki/TypeScript',
] as const

export const CHAT_QUESTIONS = [
  'What is the main argument of this article, and what evidence does it give?',
  'この記事で一番実践的なアドバイスは何ですか？',
  'What is a common criticism of this view that the article does not mention?',
] as const

export interface CompareDeps {
  fetchText(url: string): Promise<string | null>
  fetchTitle(url: string): Promise<string | null>
  summarize(title: string, text: string, model: string): Promise<string>
  translate(summary: string, model: string): Promise<string>
  answer(title: string, text: string, question: string, model: string): Promise<string>
}

export type ArticleComparison =
  | {
      status: 'ok'
      url: string
      title: string
      summary: string
      translation: string | null
      answers: { question: string; answer: string }[]
    }
  | { status: 'failed'; url: string; reason: string }

async function runModel(
  url: string,
  text: string,
  model: string,
  deps: CompareDeps
): Promise<ArticleComparison> {
  const title = (await deps.fetchTitle(url)) ?? url
  const summary = await deps.summarize(title, text, model)
  const translation = textLanguage(summary) === 'en' ? await deps.translate(summary, model) : null
  const answers = []
  for (const question of CHAT_QUESTIONS) {
    answers.push({ question, answer: await deps.answer(title, text, question, model) })
  }
  return { status: 'ok', url, title, summary, translation, answers }
}

export async function compareArticle(
  url: string,
  model: string,
  deps: CompareDeps
): Promise<ArticleComparison> {
  const text = await deps.fetchText(url)
  if (!text) return { status: 'failed', url, reason: 'page text could not be fetched' }
  try {
    return await runModel(url, text, model, deps)
  } catch (error) {
    return {
      status: 'failed',
      url,
      reason: error instanceof Error ? error.message : 'non-error thrown',
    }
  }
}
