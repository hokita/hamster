import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'

export function useBookmarkDelete(id: string | undefined, onDeleted?: () => void) {
  const navigate = useNavigate()
  const [isConfirming, setIsConfirming] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [shownId, setShownId] = useState(id)
  if (shownId !== id) {
    setShownId(id)
    setIsConfirming(false)
    setIsDeleting(false)
    setDeleteFailed(false)
  }

  const latestId = useRef(id)
  useEffect(() => {
    latestId.current = id
  }, [id])

  async function confirm() {
    if (!id) return
    const requestedId = id
    setIsConfirming(false)
    setIsDeleting(true)
    setDeleteFailed(false)
    try {
      await api.deleteBookmark(requestedId)
      if (requestedId !== latestId.current) return
      onDeleted?.()
      navigate('/', { replace: true })
    } catch {
      if (requestedId !== latestId.current) return
      setDeleteFailed(true)
      setIsDeleting(false)
    }
  }

  return {
    isConfirming,
    isDeleting,
    deleteFailed,
    askToConfirm: () => setIsConfirming(true),
    cancel: () => setIsConfirming(false),
    confirm,
  }
}
