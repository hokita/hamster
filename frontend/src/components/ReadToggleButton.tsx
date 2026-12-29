import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCircleCheck, faSpinner } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

interface ReadToggleButtonProps {
  label: string
  isRead: boolean
  onToggle: (isRead: boolean) => void
  isPending?: boolean
}

export default function ReadToggleButton({
  label,
  isRead,
  onToggle,
  isPending,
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

  return (
    <Button
      onClick={() => onToggle(!isRead)}
      disabled={isPending}
      aria-label={`Mark as ${action}: ${label}`}
    >
      {icon}
      {`Mark as ${action}`}
    </Button>
  )
}
