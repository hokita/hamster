import type { Request, Response } from 'express'
import * as db from '../../services/firestore'
import type { AudioStore } from '../../services/audioStore'

export function removeBookmark(audioStore: AudioStore | null) {
  return async (req: Request, res: Response) => {
    try {
      await db.deleteBookmark(req.params.id)
    } catch {
      res.status(500).json({ error: 'Failed to delete bookmark' })
      return
    }
    if (audioStore) {
      await audioStore.removeAll(req.params.id).catch((error: unknown) => {
        console.error(`removing audio for deleted bookmark ${req.params.id} failed:`, error)
      })
    }
    res.status(204).end()
  }
}
