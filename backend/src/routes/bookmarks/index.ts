import { Router } from 'express'
import { createSummaryGenerator } from '../../services/summaryGeneration'
import type { SummaryGenerator } from '../../services/summaryGeneration'
import { listBookmarks } from './list'
import { createBookmark } from './create'
import { readBookmark } from './read'
import { removeBookmark } from './remove'
import { makeAudio } from './audio'
import type { AudioFeature } from './audio'
import { setReadState } from './readState'
import { generateSummary } from './summary'
import { chatAboutBookmark } from './chat'

export type { AudioFeature } from './audio'

export function createBookmarksRouter({
  summaries = createSummaryGenerator(),
  audio = null,
  now = () => new Date(),
}: { summaries?: SummaryGenerator; audio?: AudioFeature | null; now?: () => Date } = {}): Router {
  const router = Router()
  router.get('/', listBookmarks)
  router.post('/', createBookmark)
  router.get('/:id', readBookmark)
  router.delete('/:id', removeBookmark(audio?.store ?? null))
  router.post('/:id/audio', makeAudio(audio, now))
  router.put('/:id/read', setReadState)
  router.post('/:id/summary', generateSummary(summaries))
  router.post('/:id/chat', chatAboutBookmark)
  return router
}
