import type { SpeechLang } from '../api'

export interface QueueItem {
  id: string
  title: string
  host: string
  lang: SpeechLang
  rev: string
}
