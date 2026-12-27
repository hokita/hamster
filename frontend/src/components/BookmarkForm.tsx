import { useState } from 'react'
import type { FormEvent } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlus, faSpinner } from '@fortawesome/free-solid-svg-icons'

interface BookmarkFormProps {
  onAdd: (bookmark: { url: string }) => Promise<void>
}

export default function BookmarkForm({ onAdd }: BookmarkFormProps) {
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
      <button
        type="submit"
        disabled={submitting}
        className="flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-2 rounded-md bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-50"
      >
        <FontAwesomeIcon
          icon={submitting ? faSpinner : faPlus}
          spin={submitting}
          aria-hidden="true"
        />
        Add bookmark
      </button>
    </form>
  )
}
