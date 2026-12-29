import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faLink, faPlay } from '@fortawesome/free-solid-svg-icons'
import type { Bookmark } from '../api'
import { formatRelativeTime } from '../relativeTime'
import { describeBookmark } from '../bookmarkLabel'
import Button from './Button'
import SummaryPreview from './SummaryPreview'
import { hostnameOf } from '../hostname'
import { originFaviconOf } from '../faviconSource'

interface BookmarkListProps {
  bookmarks: Bookmark[]
  summarizingIds?: ReadonlySet<string>
  onPlay?: (id: string) => void
  emptyMessage?: string
}

export default function BookmarkList({
  bookmarks,
  summarizingIds,
  onPlay,
  emptyMessage,
}: BookmarkListProps) {
  const [failedIcons, setFailedIcons] = useState<ReadonlySet<string>>(new Set())

  if (bookmarks.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-gray-500">
        <FontAwesomeIcon icon={faLink} size="lg" aria-hidden="true" />
        <p className="m-0 text-sm">
          {emptyMessage ?? 'No bookmarks yet — paste a URL above to add one.'}
        </p>
      </div>
    )
  }

  return (
    <ul className="flex flex-col p-4">
      {bookmarks.map((bookmark) => {
        const hostname = hostnameOf(bookmark.url)
        const iconSrc = failedIcons.has(bookmark.id)
          ? null
          : (bookmark.faviconUrl ?? originFaviconOf(bookmark.url))
        return (
          <li key={bookmark.id} className="group border-b border-gray-100 last:border-b-0">
            <div className="flex items-center">
              <NavLink
                to={`/bookmarks/${bookmark.id}`}
                aria-labelledby={`bookmark-title-${bookmark.id} bookmark-meta-${bookmark.id}`}
                className={({ isActive }) =>
                  `flex flex-1 min-w-0 items-center gap-3 py-2.5 px-1 rounded-md ${
                    isActive ? 'bg-amber-50' : 'hover:bg-gray-50'
                  }`
                }
              >
                <span className="flex items-center justify-center w-7 h-7 rounded-md bg-gray-100 text-gray-500 flex-shrink-0 overflow-hidden">
                  {iconSrc ? (
                    <img
                      src={iconSrc}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 object-contain"
                      onError={() =>
                        setFailedIcons((previous) => new Set(previous).add(bookmark.id))
                      }
                    />
                  ) : (
                    <FontAwesomeIcon icon={faLink} size="xs" aria-hidden="true" />
                  )}
                </span>
                <span className="flex-1 min-w-0">
                  <span
                    className={`line-clamp-2 break-words ${
                      bookmark.isRead ? 'font-normal text-gray-500' : 'font-medium text-gray-900'
                    }`}
                    id={`bookmark-title-${bookmark.id}`}
                  >
                    {bookmark.title}
                  </span>
                  <span className="block text-xs text-gray-500" id={`bookmark-meta-${bookmark.id}`}>
                    {hostname ? `${hostname} · ` : ''}
                    <span>
                      {summarizingIds?.has(bookmark.id)
                        ? 'Summarizing…'
                        : formatRelativeTime(bookmark.createdAt)}
                    </span>
                    {bookmark.isRead && <span> · Read</span>}
                  </span>
                  <SummaryPreview
                    shortSummary={bookmark.shortSummary}
                    isSummarizing={summarizingIds?.has(bookmark.id)}
                  />
                  {bookmark.labels && bookmark.labels.length > 0 && (
                    <span data-testid="bookmark-labels" className="mt-1 flex flex-wrap gap-1">
                      {bookmark.labels.map((label) => (
                        <span
                          key={label}
                          className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600"
                        >
                          {label}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
              </NavLink>
              {onPlay && bookmark.summary && (
                <Button
                  variant="icon"
                  onClick={() => onPlay(bookmark.id)}
                  aria-label={`Listen to ${describeBookmark(bookmark)}`}
                  title="Listen"
                >
                  <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
                </Button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
