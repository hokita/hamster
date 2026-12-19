import { createContext, useContext } from 'react'
import type { PlayerActions, PlayerSnapshot } from './engine'

export interface PlayerApi extends PlayerSnapshot, PlayerActions {
  upNext: number
}

export const PlayerContext = createContext<PlayerApi | null>(null)

export function usePlayer(): PlayerApi {
  const player = useContext(PlayerContext)
  if (!player) throw new Error('usePlayer needs a PlayerProvider')
  return player
}

export function useOptionalPlayer(): PlayerApi | null {
  return useContext(PlayerContext)
}
