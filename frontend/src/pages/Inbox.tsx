import { useCallback, useState } from 'react'
import { useMatch } from 'react-router-dom'
import { useIsWide } from '../useMediaQuery'
import BookmarkPage from './BookmarkPage'
import BookmarksPage from './BookmarksPage'
import TopBar from '../components/TopBar'

function NoSelection() {
  return (
    <div className="px-8 pt-8 text-gray-500">
      <p className="m-0 text-gray-900">No bookmark selected.</p>
      <p className="m-0 mt-1 text-sm">
        Pick one from the list to read its summary, or paste its URL in the field on the left to add
        a new one.
      </p>
    </div>
  )
}

export default function Inbox() {
  const isWide = useIsWide()
  const selectedId = useMatch('/bookmarks/:id')?.params.id
  const [changeCount, setChangeCount] = useState(0)
  const notifyChanged = useCallback(() => setChangeCount((count) => count + 1), [])

  if (!isWide) return selectedId ? <BookmarkPage /> : <BookmarksPage />

  return (
    <div className="flex h-dvh flex-col">
      <TopBar />
      <div className="grid min-h-0 flex-1 grid-cols-[var(--spacing-list-column)_minmax(0,1fr)]">
        <section aria-label="Bookmarks" className="overflow-y-auto border-r border-gray-200 pb-28">
          <BookmarksPage inColumn changeCount={changeCount} addIsPrimary={!selectedId} />
        </section>
        <section aria-label="Selected bookmark" className="min-w-0 overflow-y-auto pt-4 pb-28">
          {selectedId ? <BookmarkPage inPane onChanged={notifyChanged} /> : <NoSelection />}
        </section>
      </div>
    </div>
  )
}
