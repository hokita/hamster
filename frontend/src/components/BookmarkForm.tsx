import { useState } from 'react'
import type { FormEvent } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlus, faSpinner } from '@fortawesome/free-solid-svg-icons'
import Button from './Button'

interface BookmarkFormProps {
  onAdd: (bookmark: { url: string }) => Promise<void>
  isPrimary?: boolean
}

export default function BookmarkForm({ onAdd, isPrimary = true }: BookmarkFormProps) {
  const [url, setUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (submitting || !url.trim()) return
    setSubmitting(true)
    const added = await onAdd({ url: url.trim() }).then(
      () => true,
      () => false
    )
    if (added) setUrl('')
    setSubmitting(false)
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-2 p-4">
      <input
        id="bookmark-url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Paste a URL…"
        aria-label="URL"
        disabled={submitting}
        className="min-w-0 flex-1 border border-gray-300 rounded-md px-3 py-2 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-700"
      />
      <Button
        variant={isPrimary ? 'primary' : 'secondary'}
        className="shrink-0 whitespace-nowrap"
        type="submit"
        disabled={submitting}
      >
        <FontAwesomeIcon
          icon={submitting ? faSpinner : faPlus}
          spin={submitting}
          aria-hidden="true"
        />
        Add bookmark
      </Button>
    </form>
  )
}
