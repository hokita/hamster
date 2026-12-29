import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faSpinner,
  faTriangleExclamation,
  faWandMagicSparkles,
} from '@fortawesome/free-solid-svg-icons'
import type { SummaryNotice } from '../pages/summaryState'
import Button from './Button'
import SummaryBody from './SummaryBody'

interface SummarySectionProps {
  summary: string | undefined
  shownText: string | undefined
  isGenerating: boolean
  regenerateState: SummaryNotice | null
  emptyState: SummaryNotice
  onGenerate: () => void
}

export default function SummarySection({
  summary,
  shownText,
  isGenerating,
  regenerateState,
  emptyState,
  onGenerate,
}: SummarySectionProps) {
  if (!summary || !shownText) {
    return (
      <div className="mt-6 flex flex-col items-start gap-3">
        <p className="m-0 text-gray-500">{emptyState.message}</p>
        {emptyState.offersButton && (
          <Button
            variant="primary"
            onClick={onGenerate}
            disabled={isGenerating || emptyState.running}
          >
            <FontAwesomeIcon
              icon={isGenerating ? faSpinner : faWandMagicSparkles}
              spin={isGenerating}
              aria-hidden="true"
            />
            {isGenerating ? 'Generating…' : emptyState.failed ? 'Try again' : 'Generate summary'}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="mt-6 flex flex-col items-start gap-4">
      <div
        aria-busy={isGenerating}
        className={`transition-opacity motion-reduce:transition-none ${isGenerating ? 'opacity-50' : ''}`}
      >
        <SummaryBody summary={shownText} />
      </div>
      {isGenerating && (
        <p role="status" className="m-0 text-sm text-gray-500">
          Regenerating the summary…
        </p>
      )}
      {regenerateState?.failed && (
        <p className="m-0 flex items-center gap-2 text-sm text-red-700">
          <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
          {regenerateState.message}
        </p>
      )}
      {regenerateState?.running && (
        <p className="m-0 text-sm text-gray-500">{regenerateState.message}</p>
      )}
    </div>
  )
}
