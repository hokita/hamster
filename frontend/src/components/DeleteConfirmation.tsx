import { useEffect, useRef } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faSpinner } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

interface DeleteConfirmationProps {
  label: string
  onConfirm: () => void
  onCancel: () => void
  isDeleting?: boolean
}

export default function DeleteConfirmation({
  label,
  onConfirm,
  onCancel,
  isDeleting,
}: DeleteConfirmationProps) {
  const cancel = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    cancel.current?.focus()
  }, [])

  if (isDeleting) {
    return (
      <span role="status" aria-label={`Deleting ${label}`} className="p-2 text-gray-500">
        <FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" />
      </span>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-gray-700">Delete this bookmark?</span>
      <Button
        variant="danger"
        size="md"
        onClick={onConfirm}
        aria-label={`Confirm deleting ${label}`}
      >
        Delete
      </Button>
      <Button ref={cancel} size="md" onClick={onCancel} aria-label={`Cancel deleting ${label}`}>
        Cancel
      </Button>
    </div>
  )
}
