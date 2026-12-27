import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPause, faPlay } from '@fortawesome/free-solid-svg-icons'
import type { Bookmark, SpeechLang } from '../api'
import { textLanguage } from '../textLanguage'
import { toQueueItem } from '../player/queue'
import { useOptionalPlayer } from '../player/usePlayer'
import { useUsage } from '../usage/useUsage'

function availableLangs(bookmark: Bookmark): Record<SpeechLang, boolean> {
  const summaryLang = bookmark.summary ? textLanguage(bookmark.summary) : null
  return {
    en: summaryLang === 'en',
    ja: summaryLang === 'ja' || Boolean(bookmark.summary && bookmark.summaryTranslation),
  }
}

const LANGS: SpeechLang[] = ['en', 'ja']

export default function ListenControls({ bookmark }: { bookmark: Bookmark }) {
  const player = useOptionalPlayer()
  const { enabled } = useUsage()
  const available = availableLangs(bookmark)
  const [chosen, setChosen] = useState<SpeechLang>(() =>
    bookmark.summary ? textLanguage(bookmark.summary) : 'en'
  )
  if (!enabled || !player || !bookmark.summary) return null
  const summary = bookmark.summary
  const lang = available[chosen] ? chosen : available.en ? 'en' : 'ja'
  const item = toQueueItem({ ...bookmark, summary }, lang)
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
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={listen}
        className="inline-flex items-center gap-2 rounded-full border border-gray-300 px-4 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
      >
        <FontAwesomeIcon icon={isPlaying ? faPause : faPlay} size="xs" aria-hidden="true" />
        {isPlaying ? 'Pause' : 'Listen'}
      </button>
      <div role="group" aria-label="Read-aloud language" className="flex gap-1">
        {LANGS.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setChosen(option)}
            disabled={!available[option]}
            aria-pressed={lang === option}
            className={`rounded-full border px-3 py-1 text-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
              lang === option
                ? 'border-gray-900 text-gray-900'
                : 'border-gray-300 text-gray-500 hover:bg-gray-50'
            }`}
          >
            {option.toUpperCase()}
          </button>
        ))}
      </div>
    </div>
  )
}
