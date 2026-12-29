import type { AudioResult, Bookmark, CapDetails, UsageSummary, VideoSummaryState } from './api'

export class ResponseShapeError extends Error {
  constructor(path: string) {
    super(`Unexpected API response at ${path}`)
    this.name = 'ResponseShapeError'
  }
}

type Fields = Record<string, unknown>
type Parse<T> = (value: unknown, path: string) => T

function fields(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ResponseShapeError(path)
  }
  const entries: [string, unknown][] = Object.entries(value)
  return Object.fromEntries(entries)
}

const text: Parse<string> = (value, path) => {
  if (typeof value !== 'string') throw new ResponseShapeError(path)
  return value
}

const count: Parse<number> = (value, path) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new ResponseShapeError(path)
  return value
}

const flag: Parse<boolean> = (value, path) => {
  if (typeof value !== 'boolean') throw new ResponseShapeError(path)
  return value
}

function list<T>(parse: Parse<T>): Parse<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) throw new ResponseShapeError(path)
    return value.map((item, index) => parse(item, `${path}[${index}]`))
  }
}

function oneOf<T extends string>(options: readonly T[]): Parse<T> {
  return (value, path) => {
    const match = options.find((option) => option === value)
    if (match === undefined) throw new ResponseShapeError(path)
    return match
  }
}

function optional<K extends string, T>(
  source: Fields,
  key: K,
  parse: Parse<T>,
  path: string
): Partial<Record<K, T>> {
  const present: Partial<Record<K, T>> = {}
  if (source[key] !== undefined) present[key] = parse(source[key], `${path}.${key}`)
  return present
}

const labels = list(text)

const videoSummaryState: Parse<VideoSummaryState> = (value, path) => {
  const source = fields(value, path)
  return {
    status: oneOf(['running', 'failed'] as const)(source.status, `${path}.status`),
    ...optional(source, 'code', text, path),
    updatedAt: text(source.updatedAt, `${path}.updatedAt`),
  }
}

const bookmark: Parse<Bookmark> = (value, path) => {
  const source = fields(value, path)
  return {
    id: text(source.id, `${path}.id`),
    url: text(source.url, `${path}.url`),
    title: text(source.title, `${path}.title`),
    isRead: flag(source.isRead, `${path}.isRead`),
    createdAt: text(source.createdAt, `${path}.createdAt`),
    ...optional(source, 'faviconUrl', text, path),
    ...optional(source, 'summary', text, path),
    ...optional(source, 'shortSummary', text, path),
    ...optional(source, 'summaryTranslation', text, path),
    ...optional(source, 'labels', labels, path),
    ...optional(source, 'videoId', text, path),
    ...optional(source, 'videoSummaryState', videoSummaryState, path),
  }
}

const usageSummary: Parse<UsageSummary> = (value, path) => {
  const source = fields(value, path)
  const chars = fields(source.chars, `${path}.chars`)
  const number = (key: string) => count(source[key], `${path}.${key}`)
  return {
    month: text(source.month, `${path}.month`),
    limit: number('limit'),
    usedChars: number('usedChars'),
    okChars: number('okChars'),
    uncertainChars: number('uncertainChars'),
    pendingChars: number('pendingChars'),
    remaining: number('remaining'),
    percent: number('percent'),
    state: oneOf(['ok', 'warn', 'over'] as const)(source.state, `${path}.state`),
    syntheses: number('syntheses'),
    failures: number('failures'),
    cacheHits: number('cacheHits'),
    chars: { en: count(chars.en, `${path}.chars.en`), ja: count(chars.ja, `${path}.chars.ja`) },
    resetsAt: text(source.resetsAt, `${path}.resetsAt`),
    hardStop: flag(source.hardStop, `${path}.hardStop`),
    allowPaid: flag(source.allowPaid, `${path}.allowPaid`),
  }
}

export function parseBookmark(value: unknown): Bookmark {
  return bookmark(value, 'bookmark')
}

export function parseBookmarks(value: unknown): Bookmark[] {
  return list(bookmark)(value, 'bookmarks')
}

export function parseUsageSummary(value: unknown): UsageSummary {
  return usageSummary(value, 'usage')
}

export function parseAudioResult(value: unknown): AudioResult {
  const source = fields(value, 'audio')
  return {
    url: text(source.url, 'audio.url'),
    durationSec: count(source.durationSec, 'audio.durationSec'),
    expiresAt: text(source.expiresAt, 'audio.expiresAt'),
    usage: usageSummary(source.usage, 'audio.usage'),
  }
}

export function parseGenerated(value: unknown): {
  summary: string
  shortSummary?: string
  labels?: string[]
} {
  const source = fields(value, 'generated')
  return {
    summary: text(source.summary, 'generated.summary'),
    ...optional(source, 'shortSummary', text, 'generated'),
    ...optional(source, 'labels', labels, 'generated'),
  }
}

export function parseAnswer(value: unknown): { answer: string } {
  const source = fields(value, 'chat')
  return { answer: text(source.answer, 'chat.answer') }
}

export function parseCapDetails(value: unknown): CapDetails | null {
  try {
    const source = fields(value, 'cap')
    if (source.code !== 'free_tier_cap') return null
    return {
      code: 'free_tier_cap',
      chars: count(source.chars, 'cap.chars'),
      estimateJpy: count(source.estimateJpy, 'cap.estimateJpy'),
      usage: usageSummary(source.usage, 'cap.usage'),
    }
  } catch (error) {
    if (error instanceof ResponseShapeError) return null
    throw error
  }
}
