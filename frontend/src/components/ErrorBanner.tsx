import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRotate, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'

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
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
        >
          <FontAwesomeIcon icon={faRotate} aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  )
}
