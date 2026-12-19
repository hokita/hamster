import { createHash } from 'node:crypto'
import type { BookmarkDoc } from './firestore'
import { textLanguage } from './textLanguage'
import type { SpeechLang } from './tts'

export function speechSource(
  bookmark: Pick<BookmarkDoc, 'summary' | 'summaryTranslation'>,
  lang: SpeechLang
): string | null {
  const { summary, summaryTranslation } = bookmark
  if (!summary) return null
  const summaryLang = textLanguage(summary)
  if (summaryLang === lang) return summary
  if (lang === 'ja' && summaryTranslation) return summaryTranslation
  return null
}

export function sourceHash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}
