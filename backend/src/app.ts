import express from 'express'
import cors from 'cors'
import { authMiddleware } from './middleware/auth'
import { apiTokenAuth, apiTokenMatcher } from './middleware/apiToken'
import { createRateLimiter } from './middleware/rateLimit'
import { createBookmarksRouter } from './routes/bookmarks'
import { createMcpRequestHandler } from './mcp/server'
import { createSummaryGenerator } from './services/summaryGeneration'
import { takeSummarySlot } from './services/firestore'
import { getFirestore } from 'firebase-admin/firestore'
import type { AudioFeature } from './routes/bookmarks'
import { createTtsUsageRouter } from './routes/ttsUsage'
import { createAudioGenerator } from './services/audioGeneration'
import { createGcsAudioStore } from './services/audioStore'
import { createCloudTtsSynthesizer } from './services/tts'
import { FREE_CHARS_DEFAULT } from './services/ttsUsageRules'
import { createUsageStore } from './services/ttsUsageStore'

type Env = Record<string, string | undefined>

export function freeCharsFromEnv(env: Env): number {
  const value = Number(env.TTS_FREE_CHARS)
  return Number.isSafeInteger(value) && value > 0 ? value : FREE_CHARS_DEFAULT
}

export function audioFeatureFromEnv(env: Env): AudioFeature | null {
  const bucket = env.AUDIO_BUCKET
  if (!bucket) return null
  const store = createGcsAudioStore(bucket)
  const usage = createUsageStore({ db: getFirestore(), limit: freeCharsFromEnv(env) })
  const generator = createAudioGenerator({ synthesizer: createCloudTtsSynthesizer(), store, usage })
  return { generator, store, usage }
}

const MCP_CALLS_PER_HOUR = 60

export function createApp({
  audio = audioFeatureFromEnv(process.env),
}: { audio?: AudioFeature | null } = {}) {
  const app = express()
  app.use(cors({ origin: process.env.FRONTEND_URL || '*' }))
  app.use(express.json())
  app.get('/health', (_req, res) => res.json({ ok: true }))
  const summaries = createSummaryGenerator()
  const limiter = createRateLimiter({ limit: MCP_CALLS_PER_HOUR, windowMs: 3_600_000 })
  app.use('/api/bookmarks', authMiddleware, createBookmarksRouter({ summaries, audio }))
  app.use('/api/tts', authMiddleware, createTtsUsageRouter({ usage: audio?.usage ?? null }))
  app.all(
    '/mcp',
    apiTokenAuth({ matches: apiTokenMatcher(process.env.HAMSTER_MCP_TOKEN) }),
    createMcpRequestHandler({
      limiter,
      summaries,
      takeSummarySlot,
    })
  )
  return app
}
