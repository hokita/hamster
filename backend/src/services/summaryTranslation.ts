import { translate } from './translator'
import { storeSummaryTranslation } from './firestore'

const ATTEMPTS = 2

async function translateWithRetry(id: string, source: string): Promise<string | null> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return await translate(source)
    } catch (error) {
      console.error(`summary translation attempt ${attempt} failed for bookmark ${id}:`, error)
    }
  }
  return null
}

export async function translateSummary(id: string, source: string): Promise<void> {
  const translation = await translateWithRetry(id, source)
  if (translation === null) return
  try {
    await storeSummaryTranslation(id, source, translation)
  } catch (error) {
    console.error(`summary translation storage failed for bookmark ${id}:`, error)
  }
}
