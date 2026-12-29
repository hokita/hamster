import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faBackwardStep,
  faForwardStep,
  faPause,
  faPlay,
  faRotateLeft,
  faRotateRight,
  faSpinner,
  faXmark,
} from '@fortawesome/free-solid-svg-icons'
import { useOptionalPlayer } from '../player/usePlayer'
import type { PlayerApi } from '../player/usePlayer'
import { PLAYBACK_RATES } from '../player/engine'
import { SEEK_BACK_SEC, SEEK_FORWARD_SEC } from '../player/mediaSession'
import { formatClock } from '../player/time'
import Button from './Button'

function nextRate(rate: PlayerApi['rate']): PlayerApi['rate'] {
  const at = PLAYBACK_RATES.indexOf(rate)
  return PLAYBACK_RATES[(at + 1) % PLAYBACK_RATES.length]
}

function statusLine(player: PlayerApi): string {
  const lang = `${player.current?.lang.toUpperCase()} summary`
  const upNext = player.upNext > 0 ? ` · Up next: ${player.upNext}` : ''
  if (player.status === 'loading') return `Making audio… · ${lang}`
  if (player.status === 'blocked') return 'Stopped · this item has no saved audio'
  if (player.status === 'error') return player.error ?? "Couldn't play this audio."
  return `${formatClock(player.position)} / ${formatClock(player.duration)} · ${lang}${upNext}`
}

export default function PlayerBar() {
  const player = useOptionalPlayer()
  if (!player?.current) return null

  const isPlaying = player.status === 'playing'
  const canControl = player.status === 'playing' || player.status === 'paused'
  const percent =
    player.duration > 0
      ? Math.round((Math.min(player.position, player.duration) * 100) / player.duration)
      : 0

  return (
    <>
      <div aria-hidden="true" className="h-28 lg:hidden" />
      <div
        role="region"
        aria-label="Audio player"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-2xl mx-auto px-4 pt-2 pb-3 lg:mx-0 lg:max-w-none">
          <div
            role="progressbar"
            aria-label="Playback position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1 w-full rounded-full bg-gray-200"
          >
            <div className="h-1 rounded-full bg-amber-700" style={{ width: `${percent}%` }} />
          </div>
          <div className="mt-2 flex items-center gap-1 sm:gap-2">
            <div className="min-w-0 flex-1 lg:w-[calc(var(--spacing-list-column)-1.5rem)] lg:flex-none">
              <p className="m-0 line-clamp-2 break-words text-sm font-medium text-gray-900">
                {player.current.title}
              </p>
              <p
                className={`m-0 text-xs ${player.status === 'error' ? 'text-red-700' : 'text-gray-500'}`}
              >
                {statusLine(player)}
              </p>
            </div>
            <Button
              variant="icon"
              aria-label={`Back ${SEEK_BACK_SEC} seconds`}
              onClick={() => player.seekBy(-SEEK_BACK_SEC)}
              disabled={!canControl}
            >
              <FontAwesomeIcon icon={faRotateLeft} aria-hidden="true" />
              <span aria-hidden="true">{SEEK_BACK_SEC}</span>
            </Button>
            {player.status === 'error' ? (
              <Button size="md" onClick={player.toggle}>
                Retry
              </Button>
            ) : (
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={player.toggle}
                disabled={!canControl}
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border-2 border-amber-700 bg-white text-amber-700 hover:bg-amber-50 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                <FontAwesomeIcon
                  icon={player.status === 'loading' ? faSpinner : isPlaying ? faPause : faPlay}
                  spin={player.status === 'loading'}
                  aria-hidden="true"
                />
              </button>
            )}
            <Button
              variant="icon"
              aria-label={`Forward ${SEEK_FORWARD_SEC} seconds`}
              onClick={() => player.seekBy(SEEK_FORWARD_SEC)}
              disabled={!canControl}
            >
              <span aria-hidden="true">{SEEK_FORWARD_SEC}</span>
              <FontAwesomeIcon icon={faRotateRight} aria-hidden="true" />
            </Button>
            <Button
              variant="icon"
              aria-label="Previous"
              onClick={player.previous}
              disabled={!canControl}
              className="max-sm:hidden"
            >
              <FontAwesomeIcon icon={faBackwardStep} aria-hidden="true" />
            </Button>
            <Button
              variant="icon"
              aria-label="Next"
              onClick={player.next}
              disabled={player.upNext === 0}
            >
              <FontAwesomeIcon icon={faForwardStep} aria-hidden="true" />
            </Button>
            <Button
              variant="icon"
              className="tabular-nums"
              aria-label={`Speed ${player.rate}×`}
              onClick={() => player.setRate(nextRate(player.rate))}
            >
              {player.rate}×
            </Button>
            <Button
              variant="icon"
              aria-label="Close player"
              onClick={player.stop}
              className="max-sm:hidden"
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
