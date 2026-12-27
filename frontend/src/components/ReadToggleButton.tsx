import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCircleCheck, faSpinner } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

interface ReadToggleButtonProps {
  label: string
  isRead: boolean
  onToggle: (isRead: boolean) => void
  isPending?: boolean
  variant?: 'icon' | 'labeled'
}

export default function ReadToggleButton({
  label,
  isRead,
  onToggle,
  isPending,
  variant = 'icon',
}: ReadToggleButtonProps) {
  const action = isRead ? 'unread' : 'read'
  const icon = (
    <FontAwesomeIcon
      icon={isPending ? faSpinner : faCircleCheck}
      spin={isPending}
      className={isRead ? 'text-amber-700' : undefined}
      aria-hidden="true"
    />
  )

  if (variant === 'labeled') {
    return (
      <Button
        onClick={() => onToggle(!isRead)}
        disabled={isPending}
        aria-label={`Mark ${label} as ${action}`}
      >
        {icon}
        {`Mark as ${action}`}
      </Button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onToggle(!isRead)}
      disabled={isPending}
      aria-label={`Mark ${label} as ${action}`}
      title={`Mark as ${action}`}
      className={`flex-shrink-0 p-2 rounded-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
        isRead
          ? 'text-amber-700 hover:bg-amber-50'
          : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
      }`}
    >
      {icon}
    </button>
  )
}
