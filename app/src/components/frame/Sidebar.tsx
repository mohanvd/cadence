import * as React from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { Mark } from '@/components/ui/mark';
import { closeMenus } from '@/components/ui/popover';
import { Tooltip } from '@/components/ui/tooltip';
import { useNarrow } from '@/features/useMedia';
import { shortFolder } from '@/lib/identity';
import type { Section } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { useLibraryStore } from '@/store/libraryStore';
import { usePlaylistStore } from '@/store/playlistStore';
import { useView, useViewStore } from '@/store/viewStore';

const MUSIC: Section[] = ['albums', 'artists', 'songs'];

/** Everything there is, and the way to it. A group with nothing in it is not drawn. */
export function Sidebar() {
  const { page, settings } = useView();
  const { folders, videos, songs, missing } = useLibraryStore();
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
      <div className="scroll-slim -mx-1 flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-1 py-0.5">
        <Row icon="home" label="Home" current={at('home')} onClick={go('home')} />

        <Group label="Library">
          {videos.length > 0 && (
            <Row icon="film" label="Films" count={videos.length} current={at('films')} onClick={go('films')} />
          )}
          {songs.length > 0 && (
            <Row
              icon="music"
              label="Music"
              count={songs.length}
              current={!settings && MUSIC.includes(page.section)}
              onClick={go('albums')}
            />
          )}
        </Group>

        <Group label="Playlists">
          {lists.map((list) => (
            <Row
              key={list.id}
              icon="playlist"
              label={list.name}
              current={at('playlists', list.id)}
              onClick={go('playlists', list.id)}
            />
          ))}
        </Group>

        <Group label="Folders">
          {folders.map((folder) => (
            <Row
              key={folder}
              icon="folder"
              label={shortFolder(folder)}
              hint={folder}
              away={missing.includes(folder)}
              current={at('folders', folder)}
              onClick={go('folders', folder)}
            />
          ))}
        </Group>
      </div>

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

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const narrow = useNarrow();
  if (React.Children.toArray(children).length === 0) return null;
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-px max-[899px]:mt-3">
      {!narrow && (
        <div aria-hidden className="px-2.5 pt-[18px] pb-1.5 text-[12px] text-fg-subtle">
          {label}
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
}

const Row = React.forwardRef<HTMLButtonElement, RowProps>(
  ({ icon, label, hint, count, current, away = false, className, ...props }, ref) => {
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
          !current && (away ? 'text-fg-subtle' : 'text-fg-soft'),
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
