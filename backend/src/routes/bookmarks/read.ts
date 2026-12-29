import type { Request, Response } from 'express'
import * as db from '../../services/firestore'
import { withoutAudio } from '../../services/withoutTranslation'
import { withVideoId } from './videoId'

export async function readBookmark(req: Request, res: Response) {
  try {
    const bookmark = await db.getBookmark(req.params.id)
    if (!bookmark) {
      res.status(404).json({ error: 'Bookmark not found' })
      return
    }
    res.json(withVideoId(withoutAudio(bookmark)))
  } catch {
    res.status(500).json({ error: 'Failed to load bookmark' })
  }
}
