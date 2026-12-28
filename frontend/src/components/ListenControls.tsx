import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPause, faPlay } from '@fortawesome/free-solid-svg-icons'
import type { Bookmark, SpeechLang } from '../api'
import { toQueueItem } from '../player/queue'
import { useOptionalPlayer } from '../player/usePlayer'
import { useUsage } from '../usage/useUsage'
import Button from './Button'

export default function ListenControls({
  bookmark,
  lang,
}: {
  bookmark: Bookmark
  lang: SpeechLang
}) {
  const player = useOptionalPlayer()
  const { enabled } = useUsage()
  if (!enabled || !player || !bookmark.summary) return null
  const item = toQueueItem({ ...bookmark, summary: bookmark.summary }, lang)
  const isCurrent =
    player.current?.id === item.id &&
    player.current.lang === item.lang &&
    player.current.rev === item.rev
  const isPlaying = isCurrent && player.status === 'playing'

  function listen() {
    if (!player) return
    if (isCurrent && (player.status === 'playing' || player.status === 'paused')) {
      player.toggle()
      return
    }
    player.playQueue([item], 0)
  }

  return (
    <Button variant="primary" onClick={listen}>
      <FontAwesomeIcon icon={isPlaying ? faPause : faPlay} size="xs" aria-hidden="true" />
      {isPlaying ? 'Pause' : 'Listen'}
    </Button>
  )
}
