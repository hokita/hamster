import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPause, faPlay } from '@fortawesome/free-solid-svg-icons'
import type { Bookmark, SpeechLang } from '../api'
import { textLanguage } from '../textLanguage'
import { toQueueItem } from '../player/queue'
import { useOptionalPlayer } from '../player/usePlayer'
import { useUsage } from '../usage/useUsage'
import Button from './Button'
import ChipButton from './ChipButton'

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
      <Button size="md" onClick={listen}>
        <FontAwesomeIcon icon={isPlaying ? faPause : faPlay} size="xs" aria-hidden="true" />
        {isPlaying ? 'Pause' : 'Listen'}
      </Button>
      <div role="group" aria-label="Read-aloud language" className="flex gap-1">
        {LANGS.map((option) => (
          <ChipButton
            key={option}
            pressed={lang === option}
            onClick={() => setChosen(option)}
            disabled={!available[option]}
          >
            {option.toUpperCase()}
          </ChipButton>
        ))}
      </div>
    </div>
  )
}
