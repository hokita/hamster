import type { Bookmark, SpeechLang } from '../api'
import { textLanguage } from '../textLanguage'

export interface SummaryLanguage {
  lang: SpeechLang
  shownText: string | undefined
  offersSwitch: boolean
}

export function describeSummaryLanguage(
  bookmark: Bookmark,
  japaneseShownFor: string | null
): SummaryLanguage {
  const translation = bookmark.summaryTranslation ?? null
  const summaryLang: SpeechLang = bookmark.summary ? textLanguage(bookmark.summary) : 'en'
  const showingTranslation =
    translation !== null && japaneseShownFor !== null && japaneseShownFor === bookmark.summary
  return {
    lang: showingTranslation ? 'ja' : summaryLang,
    shownText: showingTranslation && translation ? translation : bookmark.summary,
    offersSwitch: translation !== null && summaryLang === 'en',
  }
}
