import type { Request, Response } from 'express'
import * as db from '../../services/firestore'
import { withoutTranslation } from '../../services/withoutTranslation'
import { withVideoId } from './videoId'

export async function listBookmarks(_req: Request, res: Response) {
  try {
    const bookmarks = await db.listBookmarks()
    res.json(bookmarks.map((bookmark) => withVideoId(withoutTranslation(bookmark))))
  } catch {
    res.status(500).json({ error: 'Failed to list bookmarks' })
  }
}
