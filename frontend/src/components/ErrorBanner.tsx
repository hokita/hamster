import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRotate, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

export default function ErrorBanner({
  message,
  onRetry,
  className = '',
}: {
  message: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div
      className={`flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 ${className}`}
    >
      <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <Button size="sm" className="shrink-0" onClick={onRetry}>
          <FontAwesomeIcon icon={faRotate} aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  )
}
