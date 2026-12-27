import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTrashCan, faSpinner } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

interface DeleteBookmarkButtonProps {
  label: string
  onDelete: () => void
  isDeleting?: boolean
  variant?: 'icon' | 'labeled'
}

export default function DeleteBookmarkButton({
  label,
  onDelete,
  isDeleting,
  variant = 'icon',
}: DeleteBookmarkButtonProps) {
  const [isConfirming, setIsConfirming] = useState(false)

  if (isDeleting) {
    return (
      <span
        role="status"
        aria-label={`Deleting ${label}`}
        className="flex-shrink-0 p-2 text-gray-500"
      >
        <FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" />
      </span>
    )
  }

  if (!isConfirming && variant === 'labeled') {
    return (
      <Button onClick={() => setIsConfirming(true)} aria-label={`Delete ${label}`}>
        <FontAwesomeIcon icon={faTrashCan} aria-hidden="true" />
        Delete
      </Button>
    )
  }

  if (!isConfirming) {
    return (
      <button
        type="button"
        onClick={() => setIsConfirming(true)}
        aria-label={`Delete ${label}`}
        className="flex-shrink-0 p-2 text-gray-500 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
      >
        <FontAwesomeIcon icon={faTrashCan} aria-hidden="true" />
      </button>
    )
  }

  return (
    <span className="flex flex-shrink-0 items-center gap-1.5">
      <span aria-hidden="true" className="text-xs text-gray-500">
        Delete?
      </span>
      <Button
        variant="danger"
        size="sm"
        onClick={() => {
          setIsConfirming(false)
          onDelete()
        }}
        aria-label={`Confirm deleting ${label}`}
      >
        Delete
      </Button>
      <Button
        size="sm"
        onClick={() => setIsConfirming(false)}
        aria-label={`Cancel deleting ${label}`}
      >
        Cancel
      </Button>
    </span>
  )
}
