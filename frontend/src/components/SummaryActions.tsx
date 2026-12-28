import type { Bookmark, SpeechLang } from '../api'
import { describeBookmark } from '../bookmarkLabel'
import ListenControls from './ListenControls'
import MoreMenu from './MoreMenu'
import ReadToggleButton from './ReadToggleButton'
import SegmentedControl from './SegmentedControl'

const LANGUAGES: { value: SpeechLang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
]

interface SummaryActionsProps {
  bookmark: Bookmark
  lang: SpeechLang
  onLangChange?: (lang: SpeechLang) => void
  isSwitchDisabled: boolean
  isTogglingRead: boolean
  onToggleRead: (isRead: boolean) => void
  regenerate: { isRunning: boolean; isBlocked: boolean; onSelect: () => void } | null
  onDelete: () => void
}

export default function SummaryActions({
  bookmark,
  lang,
  onLangChange,
  isSwitchDisabled,
  isTogglingRead,
  onToggleRead,
  regenerate,
  onDelete,
}: SummaryActionsProps) {
  return (
    <div
      role="group"
      aria-label="Summary actions"
      className="mt-4 flex flex-wrap items-center gap-2"
    >
      <ListenControls bookmark={bookmark} lang={lang} />
      {onLangChange && (
        <SegmentedControl
          label="Summary language"
          options={LANGUAGES}
          value={lang}
          onChange={onLangChange}
          disabled={isSwitchDisabled}
        />
      )}
      <div className="flex items-center gap-2 sm:ml-auto">
        <ReadToggleButton
          label={describeBookmark(bookmark)}
          isRead={bookmark.isRead}
          isPending={isTogglingRead}
          onToggle={onToggleRead}
        />
        <MoreMenu
          items={[
            ...(regenerate
              ? [
                  {
                    label: regenerate.isRunning ? 'Regenerating…' : 'Regenerate',
                    onSelect: regenerate.onSelect,
                    disabled: regenerate.isRunning || regenerate.isBlocked,
                  },
                ]
              : []),
            { label: 'Delete', onSelect: onDelete },
          ]}
        />
      </div>
    </div>
  )
}
