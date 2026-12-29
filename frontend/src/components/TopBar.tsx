import { signOut } from 'firebase/auth'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faRightFromBracket } from '@fortawesome/free-solid-svg-icons'
import { auth } from '../firebase'
import Button from './Button'
import UsageMeter from './UsageMeter'

export default function TopBar() {
  return (
    <header className="@container flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-200">
      <p className="m-0 text-2xl font-bold">hamster</p>
      <div className="flex items-center gap-3">
        <UsageMeter />
        <Button size="sm" onClick={() => signOut(auth)}>
          <FontAwesomeIcon icon={faRightFromBracket} aria-hidden="true" />
          Sign out
        </Button>
      </div>
    </header>
  )
}
