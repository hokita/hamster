import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTriangleExclamation } from '@fortawesome/free-solid-svg-icons'

export default function ActionError({ message }: { message: string }) {
  return (
    <p className="m-0 mt-2 flex items-center gap-2 text-sm text-red-700">
      <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
      {message}
    </p>
  )
}
