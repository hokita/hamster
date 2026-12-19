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

const ICON_BUTTON =
  'flex h-10 min-w-10 items-center justify-center gap-1 rounded-full text-gray-700 hover:bg-gray-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed'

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
      <div aria-hidden="true" className="h-28" />
      <div
        role="region"
        aria-label="Audio player"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-2xl mx-auto px-4 pt-2 pb-3">
          <div
            role="progressbar"
            aria-label="Playback position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1 w-full rounded-full bg-gray-200"
          >
            <div className="h-1 rounded-full bg-gray-900" style={{ width: `${percent}%` }} />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-sm font-medium text-gray-900">
                {player.current.title}
              </p>
              <p
                className={`m-0 text-xs ${player.status === 'error' ? 'text-red-700' : 'text-gray-500'}`}
              >
                {statusLine(player)}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Back ${SEEK_BACK_SEC} seconds`}
              onClick={() => player.seekBy(-SEEK_BACK_SEC)}
              disabled={!canControl}
              className={`${ICON_BUTTON} hidden min-[400px]:flex text-sm`}
            >
              <FontAwesomeIcon icon={faRotateLeft} aria-hidden="true" />
              <span aria-hidden="true">{SEEK_BACK_SEC}</span>
            </button>
            {player.status === 'error' ? (
              <button
                type="button"
                onClick={player.toggle}
                className="rounded-full border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Retry
              </button>
            ) : (
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={player.toggle}
                disabled={!canControl}
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-gray-900 text-white hover:bg-gray-700 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                <FontAwesomeIcon
                  icon={player.status === 'loading' ? faSpinner : isPlaying ? faPause : faPlay}
                  spin={player.status === 'loading'}
                  aria-hidden="true"
                />
              </button>
            )}
            <button
              type="button"
              aria-label={`Forward ${SEEK_FORWARD_SEC} seconds`}
              onClick={() => player.seekBy(SEEK_FORWARD_SEC)}
              disabled={!canControl}
              className={`${ICON_BUTTON} hidden min-[400px]:flex text-sm`}
            >
              <span aria-hidden="true">{SEEK_FORWARD_SEC}</span>
              <FontAwesomeIcon icon={faRotateRight} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Previous"
              onClick={player.previous}
              disabled={!canControl}
              className={`${ICON_BUTTON} hidden sm:flex`}
            >
              <FontAwesomeIcon icon={faBackwardStep} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next"
              onClick={player.next}
              disabled={player.upNext === 0}
              className={ICON_BUTTON}
            >
              <FontAwesomeIcon icon={faForwardStep} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Speed ${player.rate}×`}
              onClick={() => player.setRate(nextRate(player.rate))}
              className="rounded-full border border-gray-300 px-2 py-1 text-xs tabular-nums text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              {player.rate}×
            </button>
            <button
              type="button"
              aria-label="Close player"
              onClick={player.stop}
              className={`${ICON_BUTTON} text-gray-400`}
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
