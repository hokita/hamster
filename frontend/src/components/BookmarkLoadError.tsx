import { Link } from 'react-router-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons'
import ErrorBanner from './ErrorBanner'
import type { LoadError } from '../loadError'

export default function BookmarkLoadError({
  error,
  onRetry,
}: {
  error: LoadError
  onRetry: () => void
}) {
  return (
    <div className="max-w-2xl mx-auto px-4 pt-6">
      {error === 'not-found' ? (
        <ErrorBanner message="This bookmark no longer exists. It may have been deleted." />
      ) : (
        <ErrorBanner
          message="Couldn't load this bookmark. Check your connection, then retry."
          onRetry={onRetry}
        />
      )}
      <Link to="/" className="inline-flex items-center gap-1.5 mt-4 text-sm text-gray-500">
        <FontAwesomeIcon icon={faArrowLeft} aria-hidden="true" />
        Back to bookmarks
      </Link>
    </div>
  )
}
