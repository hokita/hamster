import type { Request, Response } from 'express'
import { describeSummaryFailure, RUNNING_ELSEWHERE } from '../../services/summaryGeneration'
import type { SummaryGenerator } from '../../services/summaryGeneration'
import { loadBookmark } from './loadBookmark'

export function generateSummary(summaries: SummaryGenerator) {
  return async (req: Request, res: Response) => {
    const bookmark = await loadBookmark(req.params.id, res)
    if (!bookmark) return

    let generation = summaries.join(bookmark.id)
    if (!generation) {
      if (summaries.isRunningElsewhere(bookmark)) {
        res.status(RUNNING_ELSEWHERE.httpStatus).json(RUNNING_ELSEWHERE.body)
        return
      }
      generation = summaries.start(bookmark)
    }

    try {
      const { summary, shortSummary, labels } = await generation
      res.json({
        summary,
        ...(shortSummary ? { shortSummary } : {}),
        ...(labels ? { labels } : {}),
      })
    } catch (error) {
      console.error(`summary generation failed for bookmark ${bookmark.id}:`, error)
      const { httpStatus, body } = describeSummaryFailure(error)
      res.status(httpStatus).json(body)
    }
  }
}
