import * as React from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { showDialog } from '@/components/library/dialogs';
import { showInExplorer } from '@/components/library/SongMenu';
import { Icon, type IconName } from '@/components/ui/icons';
import { Mark } from '@/components/ui/mark';
import { closeMenus } from '@/lib/menus';
import { Tooltip } from '@/components/ui/tooltip';
import { addFolder } from '@/features/pick';
import { useNarrow } from '@/features/useMedia';
import { shortFolder } from '@/lib/identity';
import type { Kind } from '@/lib/kinds';
import { listOf, type Section } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useLibraryStore } from '@/store/libraryStore';
import { notify, reasonOf } from '@/store/noticeStore';
import { usePlaylistStore, type Playlist } from '@/store/playlistStore';
import { useSession } from '@/store/sessionStore';
import { useView, useViewStore } from '@/store/viewStore';

const PAGES = [
  { section: 'films', label: 'Films', icon: 'film' },
  { section: 'series', label: 'Series', icon: 'series' },
  { section: 'courses', label: 'Courses', icon: 'course' },
] as const;

const MUSIC: Section[] = ['albums', 'artists', 'songs'];

const newPlaylist = () => showDialog({ kind: 'new-playlist', paths: [] });

/**
 * Everything there is, and the way to it.
 *
 * The same from the first day: a page with nothing in it yet is still a place,
 * and says how to fill it. A sidebar that only drew what was there was nearly
 * bare for whoever had just arrived.
 */
export function Sidebar() {
  const { page, settings } = useView();
  const { folders, sorted, songs, missing, scanning, progress } = useLibraryStore();
  const lists = usePlaylistStore((state) => state.lists);
  const { visit, setSettings } = useViewStore.getState();

  const go = (section: Section, id: string | null = null) => () => {
    closeMenus();
    visit(section, id);
  };
  const at = (section: Section, id: string | null = null) =>
    !settings && page.section === section && page.id === id;

  return (
    <nav
      aria-label="Library"
      className="flex w-[var(--cd-sidebar)] shrink-0 flex-col bg-surface-1 px-2.5 pb-2.5 select-none max-[899px]:w-[var(--cd-sidebar-narrow)]"
    >
      <div data-tauri-drag-region className="flex h-[var(--cd-titlebar)] shrink-0 items-center px-2.5 max-[899px]:px-2">
        <Mark size={20} cut="small" className="pointer-events-none text-[var(--cd-bone)]" />
      </div>

      {/* Settings stays where it is however long the list above it grows. The
          padding leaves room for a focus ring, which scrolling would clip. */}
      <div className="-mr-2.5 -ml-1 flex min-h-0 flex-1 flex-col gap-px overflow-y-auto py-0.5 pl-1 [--cd-scrollbar:10px] [scrollbar-gutter:stable] max-[899px]:[scrollbar-width:none] max-[899px]:mr-0">
        <Row icon="home" label="Home" current={at('home')} onClick={go('home')} />

        <Group label="Library">
          {PAGES.map(({ section, label, icon }) => {
            return (
              <Row
                key={section}
                icon={icon}
                label={label}
                count={sorted[section].length}
                current={!settings && page.section === section}
                onClick={go(section)}
              />
            );
          })}
          <Row
            icon="music"
            label="Music"
            count={songs.length}
            current={!settings && (MUSIC.includes(page.section) || (page.section === 'playlists' && !page.id))}
            onClick={go('albums')}
          />
        </Group>

        <Group
          label="Playlists"
          add={{ label: 'New playlist', run: newPlaylist }}
        >
          {lists.length === 0 && <Row icon="add" label="New playlist" quiet current={false} onClick={newPlaylist} />}
          {lists.map((list) => (
            <PlaylistMenu key={list.id} list={list}>
              <Row
                icon="playlist"
                label={list.name}
                current={at('playlists', list.id)}
                onClick={go('playlists', list.id)}
              />
            </PlaylistMenu>
          ))}
        </Group>

        <Group label="Folders" add={{ label: 'Add a folder', run: () => void addFolder() }}>
          {folders.length === 0 && (
            <Row icon="add" label="Add a folder" quiet current={false} onClick={() => void addFolder()} />
          )}
          {folders.map((folder) => (
            <FolderMenu key={folder} folder={folder} kind={sorted.kinds[folder] ?? 'films'}>
              <Row
                icon="folder"
                label={shortFolder(folder)}
                hint={folder}
                away={missing.includes(folder)}
                current={at('folders', folder)}
                onClick={go('folders', folder)}
              />
            </FolderMenu>
          ))}
        </Group>
      </div>

      {scanning && (
        <p role="status" className="truncate px-2.5 py-2 text-[12px] text-fg-subtle tabular-nums max-[899px]:sr-only">
          {progress ? `Reading ${progress.done} of ${progress.total}` : 'Looking through your folders'}
        </p>
      )}
      <Row
        icon="settings"
        label="Settings"
        current={settings}
        onClick={() => {
          closeMenus();
          setSettings(true);
        }}
      />
    </nav>
  );
}

/** What can be done with a playlist from outside it. */
function PlaylistMenu({ list, children }: { list: Playlist; children: React.ReactElement }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem icon="play" onSelect={() => useSession.getState().playList(list.paths, 0, list.name, listOf('playlists', list.id))}>
          Play
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem icon="edit" onSelect={() => showDialog({ kind: 'rename-playlist', list })}>
          Rename
        </ContextMenuItem>
        <ContextMenuItem icon="export" onSelect={() => void usePlaylistStore.getState().exportFile(list)}>
          Export
        </ContextMenuItem>
        <ContextMenuItem icon="remove" onSelect={() => showDialog({ kind: 'delete-playlist', list })}>
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** What can be done with a watched folder. */
function FolderMenu({ folder, kind, children }: { folder: string; kind: Kind; children: React.ReactElement }) {
  const { setKind, scan } = useLibraryStore.getState();
  const tell = (err: unknown) => notify(reasonOf(err));
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuLabel>This folder holds</ContextMenuLabel>
        <ContextMenuRadioGroup
          value={kind}
          onValueChange={(next) => void setKind(folder, next as Kind).catch(tell)}
        >
          <ContextMenuRadioItem value="films">Films and series</ContextMenuRadioItem>
          <ContextMenuRadioItem value="courses">Courses</ContextMenuRadioItem>
          <ContextMenuRadioItem value="music">Music</ContextMenuRadioItem>
        </ContextMenuRadioGroup>
        <ContextMenuSeparator />
        <ContextMenuItem icon="reveal" onSelect={() => void showInExplorer(folder)}>
          Show in Explorer
        </ContextMenuItem>
        <ContextMenuItem icon="refresh" onSelect={() => void scan().catch(tell)}>
          Look for changes
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem icon="close" onSelect={() => showDialog({ kind: 'remove-folder', folder })}>
          Remove from library
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function Group({ label, add, children }: {
  label: string;
  add?: { label: string; run: () => void };
  children: React.ReactNode;
}) {
  const narrow = useNarrow();
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-px max-[899px]:mt-3">
      {!narrow && (
        <div className="flex items-end justify-between px-2.5 pt-[18px] pb-1.5 text-[12px] text-fg-subtle">
          <span aria-hidden>{label}</span>
          {add && (
            <Tooltip label={add.label}>
              <button
                type="button"
                aria-label={add.label}
                onClick={add.run}
                className="-my-1 -mr-1.5 grid size-6 place-items-center rounded-[4px] hover:bg-hover hover:text-fg"
              >
                <Icon name="add" size={16} />
              </button>
            </Tooltip>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

export interface RowProps extends Omit<React.ComponentPropsWithoutRef<'button'>, 'children'> {
  icon: IconName;
  label: string;
  /** More than the label says, for the tooltip. */
  hint?: string;
  count?: number;
  current: boolean;
  /** On a drive that is not connected. */
  away?: boolean;
  /** An offer, among places. */
  quiet?: boolean;
}

const Row = React.forwardRef<HTMLButtonElement, RowProps>(
  ({ icon, label, hint, count, current, away = false, quiet = false, className, ...props }, ref) => {
    const narrow = useNarrow();
    const row = (
      <button
        ref={ref}
        type="button"
        aria-current={current ? 'page' : undefined}
        aria-label={narrow ? `${label}${away ? ', unplugged' : ''}` : undefined}
        className={cn(
          'flex h-8 w-full shrink-0 items-center gap-[11px] rounded-[6px] px-2.5 text-left text-[13px] transition-colors duration-[120ms]',
          'max-[899px]:justify-center max-[899px]:px-0',
          current ? 'bg-selected text-fg' : 'hover:bg-hover hover:text-fg',
          !current && (away || quiet ? 'text-fg-subtle' : 'text-fg-soft'),
          className,
        )}
        {...props}
      >
        <Icon name={icon} size={18} className="shrink-0" />
        {!narrow && (
          <>
            <bdi className="min-w-0 truncate">{label}</bdi>
            {(count !== undefined || away) && (
              <span className="ml-auto shrink-0 text-[12px] text-fg-subtle tabular-nums">
                {away ? 'unplugged' : count!.toLocaleString()}
              </span>
            )}
          </>
        )}
      </button>
    );
    const said = [hint ?? (narrow ? label : ''), narrow && away ? 'unplugged' : ''].filter(Boolean).join(', ');
    return said ? (
      <Tooltip label={said} side="right">
        {row}
      </Tooltip>
    ) : (
      row
    );
  },
);
Row.displayName = 'Row';
