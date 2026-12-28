import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons'
import type { RefObject } from 'react'
import type { Bookmark } from '../api'
import { formatRelativeTime } from '../relativeTime'

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname
  } catch {
    return null
  }
}

interface BookmarkHeaderProps {
  bookmark: Bookmark
  headingRef?: RefObject<HTMLHeadingElement>
}

export default function BookmarkHeader({ bookmark, headingRef }: BookmarkHeaderProps) {
  return (
    <>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="mt-4 mb-1 text-2xl font-bold text-gray-900 outline-none"
      >
        {bookmark.title}
      </h1>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-gray-500">
        <a
          href={bookmark.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-gray-700"
        >
          {hostnameOf(bookmark.url) ?? bookmark.url}
          <FontAwesomeIcon icon={faArrowUpRightFromSquare} size="xs" aria-hidden="true" />
        </a>
        <span>· {formatRelativeTime(bookmark.createdAt)}</span>
        {bookmark.labels && bookmark.labels.length > 0 && (
          <span data-testid="bookmark-labels" className="ml-1 flex flex-wrap gap-1.5">
            {bookmark.labels.map((label) => (
              <span
                key={label}
                className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600"
              >
                {label}
              </span>
            ))}
          </span>
        )}
      </div>
    </>
  )
}
