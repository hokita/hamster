import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { api } from '../api'
import type { Bookmark } from '../api'
import { useOptionalPlayer } from '../player/usePlayer'

interface PendingRead {
  token: number
  isRead: boolean
  settledAtFetchId: number | null
}

interface ReadStateOptions {
  id: string | undefined
  bookmark: Bookmark | null
  setBookmark: Dispatch<SetStateAction<Bookmark | null>>
  fetchCounter: { current: number }
  notifyChanged: () => void
}

export function useReadState({
  id,
  bookmark,
  setBookmark,
  fetchCounter,
  notifyChanged,
}: ReadStateOptions) {
  const [isToggling, setIsToggling] = useState(false)
  const [failed, setFailed] = useState(false)
  const [shownId, setShownId] = useState(id)
  if (shownId !== id) {
    setShownId(id)
    setIsToggling(false)
    setFailed(false)
  }
  const pendingRead = useRef<PendingRead | null>(null)
  const token = useRef(0)
  const latestId = useRef(id)
  useEffect(() => {
    latestId.current = id
    pendingRead.current = null
  }, [id])

  const adopt = useCallback((result: Bookmark, issuedFetchId: number): Bookmark => {
    const pending = pendingRead.current
    if (pending === null) return result
    const answeredAfterWrite =
      pending.settledAtFetchId !== null && issuedFetchId > pending.settledAtFetchId
    if (answeredAfterWrite || result.isRead === pending.isRead) {
      pendingRead.current = null
      return result
    }
    return { ...result, isRead: pending.isRead }
  }, [])

  async function toggle(isRead: boolean) {
    if (!id) return
    const requestedId = id
    const mine = ++token.current
    pendingRead.current = { token: mine, isRead, settledAtFetchId: null }
    setIsToggling(true)
    setFailed(false)
    setBookmark((previous) => (previous ? { ...previous, isRead } : previous))
    const isCurrent = () => token.current === mine && requestedId === latestId.current
    try {
      await api.setReadState(requestedId, isRead)
      notifyChanged()
      if (isCurrent()) {
        pendingRead.current = { token: mine, isRead, settledAtFetchId: fetchCounter.current }
        setBookmark((previous) =>
          previous && previous.id === requestedId && previous.isRead !== isRead
            ? { ...previous, isRead }
            : previous
        )
      }
    } catch {
      if (pendingRead.current?.token !== mine) return
      pendingRead.current = null
      if (requestedId !== latestId.current) return
      setBookmark((previous) => (previous ? { ...previous, isRead: !isRead } : previous))
      setFailed(true)
    } finally {
      if (isCurrent()) setIsToggling(false)
    }
  }

  const player = useOptionalPlayer()
  const latestBookmark = useRef<Bookmark | null>(null)
  const latestToggle = useRef(toggle)
  useEffect(() => {
    latestBookmark.current = bookmark
    latestToggle.current = toggle
  })
  const onItemEnded = player?.onItemEnded
  useEffect(() => {
    if (!onItemEnded) return
    return onItemEnded((endedId) => {
      const shown = latestBookmark.current
      if (!shown || shown.id !== endedId) return false
      if (!shown.isRead) void latestToggle.current(true)
      return true
    })
  }, [onItemEnded])

  return { isToggling, failed, adopt, toggle }
}
