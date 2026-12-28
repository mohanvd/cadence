import { Icon } from '@/components/ui/icons';
import { MenuItem, MenuSeparator } from '@/components/ui/popover';
import type { PlayerFeatures } from '@/features/usePlayerFeatures';
import { formatTime } from '@/lib/format';
import { notify } from '@/store/noticeStore';
import { useDuration, usePlayerActions } from '@/store/playerStore';

/** The moments marked in this file. Press one to go there. */
export function BookmarkList({ features }: { features: PlayerFeatures }) {
  const { bookmarks, addBookmarkAtPlayhead } = features;
  const { seek } = usePlayerActions();
  const duration = useDuration();

  return (
    <>
      <MenuItem onSelect={() => void addBookmarkAtPlayhead()} trailing={<span>B</span>}>
        Add one here
      </MenuItem>
      {bookmarks.bookmarks.length > 0 && <MenuSeparator />}
      {bookmarks.bookmarks.map(({ id, time, note }) => (
        <div key={id} className="group flex items-center rounded-[6px] pr-1 hover:bg-hover">
          <button
            type="button"
            onClick={() => seek(time)}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-[6px] px-2.5 py-1.5 text-left"
          >
            <span className="shrink-0 text-fg tabular-nums">{formatTime(time, duration)}</span>
            <bdi className="truncate text-fg-muted">{note}</bdi>
          </button>
          <button
            type="button"
            aria-label={`Remove the bookmark at ${formatTime(time, duration)}`}
            onClick={() => void bookmarks.remove(id)}
            className="shrink-0 rounded-[4px] p-1.5 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger focus-visible:opacity-100"
          >
            <Icon name="remove" size={14} />
          </button>
        </div>
      ))}
      {bookmarks.bookmarks.length > 0 && (
        <>
          <MenuSeparator />
          <MenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(bookmarks.asText());
              notify('Bookmarks copied');
            }}
          >
            Copy as text
          </MenuItem>
        </>
      )}
    </>
  );
}
