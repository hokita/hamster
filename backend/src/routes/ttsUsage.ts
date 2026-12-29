import { z } from 'zod'
import { Router } from 'express'
import type { Request, Response } from 'express'
import type { UsageStore } from '../services/ttsUsageStore'

const settingsPatchSchema = z
  .strictObject({ hardStop: z.boolean().optional(), allowPaidThisMonth: z.boolean().optional() })
  .refine((patch) => Object.keys(patch).length > 0)

function parseSettings(body: unknown): z.infer<typeof settingsPatchSchema> | null {
  const parsed = settingsPatchSchema.safeParse(body)
  return parsed.success ? parsed.data : null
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
