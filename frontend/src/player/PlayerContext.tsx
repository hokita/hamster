import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { UsageSummary } from '../api'
import { createPlayerEngine, INITIAL_SNAPSHOT } from './engine'
import { PlayerContext } from './usePlayer'
import type { PlayerApi } from './usePlayer'

export function PlayerProvider({
  children,
  onUsage,
}: {
  children: ReactNode
  onUsage?: (usage: UsageSummary) => void
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [snapshot, setSnapshot] = useState(INITIAL_SNAPSHOT)
  const [engine] = useState(() => createPlayerEngine({ onChange: setSnapshot }))

  useEffect(() => {
    engine.setUsageListener(onUsage)
  }, [engine, onUsage])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    return engine.attach(audio)
  }, [engine])

  const value = useMemo<PlayerApi>(
    () => ({
      ...snapshot,
      upNext: snapshot.index >= 0 ? snapshot.queueLength - snapshot.index - 1 : 0,
      playQueue: engine.playQueue,
      toggle: engine.toggle,
      seekBy: engine.seekBy,
      seekTo: engine.seekTo,
      next: engine.next,
      previous: engine.previous,
      setRate: engine.setRate,
      retryBlocked: engine.retryBlocked,
      playSavedOnly: engine.playSavedOnly,
      stop: engine.stop,
      onItemEnded: engine.onItemEnded,
    }),
    [snapshot, engine]
  )

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <audio ref={audioRef} preload="auto" className="hidden" />
    </PlayerContext.Provider>
  )
}
