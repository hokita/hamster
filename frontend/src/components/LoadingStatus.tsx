import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faSpinner } from '@fortawesome/free-solid-svg-icons'

export default function LoadingStatus({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex justify-center py-10 text-gray-500">
      <FontAwesomeIcon icon={faSpinner} spin size="lg" aria-hidden="true" />
    </div>
  )
}
