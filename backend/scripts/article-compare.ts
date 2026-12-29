import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fetchArticleText } from '../src/services/articleFetcher'
import { fetchMetadata } from '../src/services/metadataFetcher'
import { summarize } from '../src/services/summarizer'
import { translate } from '../src/services/translator'
import { answerQuestion } from '../src/services/articleChat'
import {
  COMPARE_ARTICLES,
  compareArticle,
  type ArticleComparison,
  type CompareDeps,
} from './compareArticles'
import { parseArticleCompareArgs } from './compareOptions'

const deps: CompareDeps = {
  fetchText: fetchArticleText,
  fetchTitle: async (url) => (await fetchMetadata(url)).title,
  summarize: (title, text, model) => summarize(title, text, 'page', model),
  translate,
  answer: (title, text, question, model) =>
    answerQuestion(title, text, [{ role: 'user', text: question }], 'page', model),
}

function render(model: string, result: ArticleComparison): string {
  const header = [`# ${result.url}`, '', `Model: ${model}`, '']
  if (result.status === 'failed') return [...header, `Failed: ${result.reason}`, ''].join('\n')
  return [
    ...header,
    `Title: ${result.title}`,
    '',
    '## Summary',
    '',
    result.summary,
    '',
    '## Translation',
    '',
    result.translation ?? 'Not translated: the summary is not English.',
    '',
    ...result.answers.flatMap(({ question, answer }) => [`## Q: ${question}`, '', answer, '']),
  ].join('\n')
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function main(): Promise<void> {
  const options = parseArticleCompareArgs(process.argv.slice(2))
  if (!process.env.GEMINI_API_KEY) fail('GEMINI_API_KEY is not set')
  await mkdir(options.outDir, { recursive: true })

  for (const [index, url] of COMPARE_ARTICLES.entries()) {
    const result = await compareArticle(url, options.model, deps)
    const file = join(options.outDir, `${String(index + 1).padStart(2, '0')}.md`)
    await writeFile(file, render(options.model, result))
    console.log(`${file}: ${result.status}`)
  }
}

main().catch((err) => {
  console.error('Failed:', err instanceof Error ? err.message : 'non-error thrown')
  process.exit(1)
})
