import { Router } from 'express'
import type { Request, Response } from 'express'
import type { UsageStore } from '../services/ttsUsageStore'

const SETTING_KEYS = ['hardStop', 'allowPaidThisMonth'] as const

type SettingsPatch = { hardStop?: boolean; allowPaidThisMonth?: boolean }

function parseSettings(body: unknown): SettingsPatch | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const entries = Object.entries(body)
  if (entries.length === 0) return null
  const patch: SettingsPatch = {}
  for (const [key, value] of entries) {
    if (!(SETTING_KEYS as readonly string[]).includes(key) || typeof value !== 'boolean') {
      return null
    }
    patch[key as (typeof SETTING_KEYS)[number]] = value
  }
  return patch
}

export function createTtsUsageRouter({ usage }: { usage: UsageStore | null }): Router {
  const router = Router()

  if (usage === null) {
    router.use((_req: Request, res: Response) => {
      res.status(503).json({ error: 'Read-aloud is not configured', code: 'audio_disabled' })
    })
    return router
  }

  router.get('/usage', async (_req: Request, res: Response) => {
    try {
      res.json(await usage.getUsage())
    } catch (error) {
      console.error('reading read-aloud usage failed:', error)
      res.status(500).json({ error: 'Failed to read the read-aloud usage' })
    }
  })

  router.put('/settings', async (req: Request, res: Response) => {
    const patch = parseSettings(req.body)
    if (!patch) {
      res.status(400).json({ error: 'Send hardStop and/or allowPaidThisMonth as booleans' })
      return
    }
    try {
      res.json(await usage.updateSettings(patch))
    } catch (error) {
      console.error('updating read-aloud settings failed:', error)
      res.status(500).json({ error: 'Failed to update the read-aloud settings' })
    }
  })

  return router
}
