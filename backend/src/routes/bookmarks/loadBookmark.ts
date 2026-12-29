import type { Response } from 'express'
import * as db from '../../services/firestore'
import type { BookmarkDoc } from '../../services/firestore'

export async function loadBookmark(id: string, res: Response): Promise<BookmarkDoc | null> {
  let bookmark
  try {
    bookmark = await db.getBookmark(id)
  } catch {
    res.status(500).json({ error: 'Failed to load bookmark' })
    return null
  }
  if (!bookmark) {
    res.status(404).json({ error: 'Bookmark not found' })
    return null
  }
  return bookmark
}
