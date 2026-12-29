import type { Request, Response } from 'express'
import * as db from '../../services/firestore'
import { parseReadState } from '../bookmarkBodies'

export async function setReadState(req: Request, res: Response) {
  const isRead = parseReadState(req.body)
  if (isRead === null) {
    res.status(400).json({ error: 'isRead must be a boolean' })
    return
  }
  try {
    const updated = await db.setReadState(req.params.id, isRead)
    if (!updated) {
      res.status(404).json({ error: 'Bookmark not found' })
      return
    }
    res.status(204).end()
  } catch {
    res.status(500).json({ error: 'Failed to update the read state' })
  }
}
