import { auth } from './firebase'
import {
  parseAnswer,
  parseAudioResult,
  parseBookmark,
  parseBookmarks,
  parseGenerated,
  parseUsageSummary,
} from './apiParse'

export interface Bookmark {
  id: string
  url: string
  title: string
  faviconUrl?: string
  summary?: string
  shortSummary?: string
  summaryTranslation?: string
  labels?: string[]
  isRead: boolean
  createdAt: string
  videoId?: string
  videoSummaryState?: VideoSummaryState
}

export interface VideoSummaryState {
  status: 'running' | 'failed'
  code?: string
  updatedAt: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly body?: unknown

  constructor(status: number, code?: string, body?: unknown) {
    super(`API error: ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.body = body
  }
}

export type SpeechLang = 'en' | 'ja'

export interface UsageSummary {
  month: string
  limit: number
  usedChars: number
  okChars: number
  uncertainChars: number
  pendingChars: number
  remaining: number
  percent: number
  state: 'ok' | 'warn' | 'over'
  syntheses: number
  failures: number
  cacheHits: number
  chars: { en: number; ja: number }
  resetsAt: string
  hardStop: boolean
  allowPaid: boolean
}

export interface AudioResult {
  url: string
  durationSec: number
  expiresAt: string
  usage: UsageSummary
}

export interface CapDetails {
  code: 'free_tier_cap'
  chars: number
  estimateJpy: number
  usage: UsageSummary
}

export interface ChatMessage {
  role: 'user' | 'model'
  text: string
}

const BASE_URL = import.meta.env.VITE_API_URL ?? ''

function errorCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('code' in body)) return undefined
  return typeof body.code === 'string' ? body.code : undefined
}

async function send(path: string, options?: RequestInit): Promise<Response> {
  const token = await auth.currentUser?.getIdToken()
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options?.headers,
    },
  })
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    throw new ApiError(res.status, errorCode(body), body ?? undefined)
  }
  return res
}

async function request<T>(
  path: string,
  parse: (value: unknown) => T,
  options?: RequestInit
): Promise<T> {
  const res = await send(path, options)
  const body: unknown = await res.json()
  return parse(body)
}

async function requestVoid(path: string, options?: RequestInit): Promise<void> {
  await send(path, options)
}

export const api = {
  listBookmarks: () => request('/api/bookmarks', parseBookmarks),
  createBookmark: (bookmark: { url: string }) =>
    request('/api/bookmarks', parseBookmark, {
      method: 'POST',
      body: JSON.stringify(bookmark),
    }),
  getBookmark: (id: string) => request(`/api/bookmarks/${id}`, parseBookmark),
  deleteBookmark: (id: string) => requestVoid(`/api/bookmarks/${id}`, { method: 'DELETE' }),
  setReadState: (id: string, isRead: boolean) =>
    requestVoid(`/api/bookmarks/${id}/read`, {
      method: 'PUT',
      body: JSON.stringify({ isRead }),
    }),
  generateSummary: (id: string) =>
    request(`/api/bookmarks/${id}/summary`, parseGenerated, { method: 'POST' }),
  createAudio: (id: string, lang: SpeechLang, options?: { savedOnly?: boolean }) =>
    request(`/api/bookmarks/${id}/audio`, parseAudioResult, {
      method: 'POST',
      body: JSON.stringify({ lang, ...(options?.savedOnly ? { savedOnly: true } : {}) }),
    }),
  getTtsUsage: () => request('/api/tts/usage', parseUsageSummary),
  updateTtsSettings: (settings: { hardStop?: boolean; allowPaidThisMonth?: boolean }) =>
    request('/api/tts/settings', parseUsageSummary, {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  askQuestion: (id: string, messages: ChatMessage[]) =>
    request(`/api/bookmarks/${id}/chat`, parseAnswer, {
      method: 'POST',
      body: JSON.stringify({ messages }),
    }),
}
