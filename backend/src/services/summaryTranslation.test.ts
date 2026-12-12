import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./translator', () => ({
  translate: vi.fn(),
}))
vi.mock('./firestore', () => ({
  storeSummaryTranslation: vi.fn(),
}))

import { translateSummary } from './summaryTranslation'
import { translate } from './translator'
import { storeSummaryTranslation } from './firestore'

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('translateSummary', () => {
  it('stores the translation against the summary it was made from', async () => {
    vi.mocked(translate).mockResolvedValue('J')
    vi.mocked(storeSummaryTranslation).mockResolvedValue(true)

    await translateSummary('1', 'S')

    expect(translate).toHaveBeenCalledWith('S')
    expect(storeSummaryTranslation).toHaveBeenCalledWith('1', 'S', 'J')
  })

  it('retries the translation once after a failure', async () => {
    vi.mocked(translate).mockRejectedValueOnce(new Error('gemini 503')).mockResolvedValueOnce('J')
    vi.mocked(storeSummaryTranslation).mockResolvedValue(true)

    await translateSummary('1', 'S')

    expect(translate).toHaveBeenCalledTimes(2)
    expect(storeSummaryTranslation).toHaveBeenCalledWith('1', 'S', 'J')
  })

  it('gives up after a second failure without storing or rejecting', async () => {
    vi.mocked(translate).mockRejectedValue(new Error('gemini 503'))

    await expect(translateSummary('1', 'S')).resolves.toBeUndefined()

    expect(translate).toHaveBeenCalledTimes(2)
    expect(storeSummaryTranslation).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalled()
  })

  it('logs a failed store without rejecting', async () => {
    vi.mocked(translate).mockResolvedValue('J')
    vi.mocked(storeSummaryTranslation).mockRejectedValue(new Error('firestore down'))

    await expect(translateSummary('1', 'S')).resolves.toBeUndefined()

    expect(console.error).toHaveBeenCalled()
  })
})
