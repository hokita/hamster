import { z } from 'zod'
import type { AudioMeta, BookmarkDoc } from './firestore'

const VIDEO_SUMMARY_CODES = [
  'video_too_long',
  'video_unavailable',
  'video_live',
  'video_no_content',
  'video_length_unknown',
  'generic',
] as const

export type VideoSummaryCode = (typeof VIDEO_SUMMARY_CODES)[number]

const timestamp = z.custom<{ toDate: () => Date }>(
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof value.toDate === 'function'
)

const optionalText = z.string().optional().catch(undefined)

const videoSummaryStateSchema = z.object({
  status: z.enum(['running', 'failed']),
  code: z.enum(VIDEO_SUMMARY_CODES).optional(),
  updatedAt: timestamp,
})

const audioMetaSchema = z.object({
  path: z.string(),
  sourceHash: z.string(),
  durationSec: z.number(),
  createdAt: timestamp,
})

const optionalAudioMeta = audioMetaSchema.optional().catch(undefined)

const stringElements = z
  .array(z.unknown())
  .transform((items) => items.filter((item): item is string => typeof item === 'string'))

const bookmarkDocSchema = z.object({
  url: z.string(),
  title: z.string(),
  createdAt: timestamp,
  faviconUrl: optionalText,
  summary: optionalText,
  shortSummary: optionalText,
  summaryTranslation: optionalText,
  labels: stringElements.optional().catch(undefined),
  isRead: z.boolean().catch(false),
  videoSummaryState: videoSummaryStateSchema.optional().catch(undefined),
  audio: z.object({ en: optionalAudioMeta, ja: optionalAudioMeta }).optional().catch(undefined),
})

type StoredAudio = z.infer<typeof bookmarkDocSchema>['audio']
type StoredAudioMeta = z.infer<typeof audioMetaSchema>

function toAudioMeta(meta: StoredAudioMeta): AudioMeta {
  return { ...meta, createdAt: meta.createdAt.toDate().toISOString() }
}

function toAudio(audio: StoredAudio): BookmarkDoc['audio'] {
  if (!audio || (!audio.en && !audio.ja)) return undefined
  return {
    ...(audio.en ? { en: toAudioMeta(audio.en) } : {}),
    ...(audio.ja ? { ja: toAudioMeta(audio.ja) } : {}),
  }
}

export function parseBookmarkDoc(id: string, data: unknown): BookmarkDoc | null {
  const parsed = bookmarkDocSchema.safeParse(data)
  if (!parsed.success) return null
  const doc = parsed.data
  const state = doc.videoSummaryState
  const audio = toAudio(doc.audio)
  return {
    id,
    url: doc.url,
    title: doc.title,
    ...(doc.faviconUrl !== undefined ? { faviconUrl: doc.faviconUrl } : {}),
    ...(doc.summary !== undefined ? { summary: doc.summary } : {}),
    ...(doc.shortSummary !== undefined ? { shortSummary: doc.shortSummary } : {}),
    ...(doc.summaryTranslation !== undefined ? { summaryTranslation: doc.summaryTranslation } : {}),
    ...(doc.labels !== undefined ? { labels: doc.labels } : {}),
    isRead: doc.isRead,
    ...(state
      ? {
          videoSummaryState: {
            status: state.status,
            ...(state.code !== undefined ? { code: state.code } : {}),
            updatedAt: state.updatedAt.toDate().toISOString(),
          },
        }
      : {}),
    ...(audio ? { audio } : {}),
    createdAt: doc.createdAt.toDate().toISOString(),
  }
}

const counter = z.number().catch(0)

const monthlyDocSchema = z.object({
  okChars: counter,
  uncertainChars: counter,
  pendingChars: counter,
  syntheses: counter,
  failures: counter,
  cacheHits: counter,
  chars: z.object({ en: counter, ja: counter }).catch({ en: 0, ja: 0 }),
})

export type MonthlyCounts = z.infer<typeof monthlyDocSchema>

export function parseMonthlyDoc(data: unknown): MonthlyCounts {
  const parsed = monthlyDocSchema.safeParse(data)
  return parsed.success ? parsed.data : monthlyDocSchema.parse({})
}

const settingsDocSchema = z.object({
  hardStop: z.boolean().optional().catch(undefined),
  allowPaidMonth: optionalText,
})

export type UsageSettings = z.infer<typeof settingsDocSchema>

export function parseSettingsDoc(data: unknown): UsageSettings {
  const parsed = settingsDocSchema.safeParse(data)
  return parsed.success ? parsed.data : {}
}
