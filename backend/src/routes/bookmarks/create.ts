import type { Request, Response } from 'express'
import { saveBookmark } from '../../services/bookmarkSave'
import { parseCreateUrl } from '../bookmarkBodies'
import { withVideoId } from './videoId'

export async function createBookmark(req: Request, res: Response) {
  const url = parseCreateUrl(req.body)
  if (url === null) {
    res.status(400).json({ error: 'url is required' })
    return
  }
  if (!/^https?:\/\//.test(url)) {
    res.status(400).json({ error: 'url must be an http(s) URL' })
    return
  }
  try {
    const bookmark = await saveBookmark(url)
    res.status(201).json(withVideoId(bookmark))
  } catch {
    res.status(500).json({ error: 'Failed to create bookmark' })
  }
}
