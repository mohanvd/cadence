import * as React from 'react';
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu';
import { Icon } from '@/components/ui/icons';
import { useRows } from '@/components/ui/scroller';
import { formatAgo, formatTime } from '@/lib/format';
import { pathKey } from '@/lib/identity';
import type { Song, SongOrder } from '@/lib/library';
import * as selecting from '@/lib/selection';
import { cn } from '@/lib/utils';
import { useIsPaused } from '@/store/playerStore';
import { usePlayingPath } from '@/store/sessionStore';
import { Artwork } from './Artwork';
import { SongMenu } from './SongMenu';
import { dropLine, useReorder } from './useReorder';

export type Column = 'number' | 'sleeve' | 'album' | 'added';

export interface TrackListProps {
  songs: readonly Song[];
  label: string;
  columns: readonly Column[];
  onPlay: (at: number) => void;
  /** Present when rows can be taken out of the list. */
  onRemove?: ((rows: number[]) => void) | undefined;
  /** Present when the list has an order of its own to change. */
  onMove?: ((from: number, to: number) => void) | undefined;
  /** Leave out names that would be the same all the way down. */
  artist?: string | undefined;
  sort?: { order: SongOrder; reverse: boolean; onSort: (order: SongOrder) => void };
}

const HEADER = 32;

/** One width for each column, shared by the header and every row. */
function templateOf(columns: readonly Column[]): string {
  const has = (column: Column) => columns.includes(column);
  return [
    has('number') && '32px',
    has('sleeve') && '36px',
    'minmax(0,1.4fr)',
    has('album') && 'minmax(0,1fr)',
    has('added') && '112px',
    '56px',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Tracks, as rows that behave like a list in Windows.
 *
 * One click chooses, two play; Shift and Ctrl choose several, and the arrows,
 * Enter, Delete and Ctrl+A do what they do in Explorer. Alt with an arrow moves
 * a row where the list has an order to change.
 */
export function TrackList({
  songs,
  label,
  columns,
  onPlay,
  onRemove,
  onMove,
  artist,
  sort,
}: TrackListProps) {
  const rowHeight = columns.includes('sleeve') ? 52 : 44;
  const heights = React.useMemo(() => songs.map(() => rowHeight), [songs, rowHeight]);
  const rows = useRows(heights);
  const [selection, setSelection] = React.useState(selecting.NOTHING);
  const reorder = useReorder(rows.ref, rowHeight, songs.length, onMove);
  const playing = usePlayingPath();
  const playingKey = playing && pathKey(playing);
  const template = templateOf(columns);
  const id = React.useId();

  // Rows are chosen by position, so another list starts with nothing chosen.
  const [shown, setShown] = React.useState(songs);
  if (shown !== songs) {
    setShown(songs);
    if (shown.length !== songs.length || shown.some((song, at) => song.path !== songs[at]?.path)) {
      const { cursor } = selection;
      setSelection(cursor >= 0 && cursor < songs.length ? selecting.only(cursor) : selecting.NOTHING);
    }
  }

  const picked = selecting.inOrder(selection);
  const move = (to: number) => {
    if (!onMove || to < 0 || to >= songs.length) return;
    onMove(selection.cursor, to);
    setSelection(selecting.only(to));
    rows.reveal(to);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const { key } = event;
    const to = selecting.step(key, selection.cursor, songs.length, rows.page());
    if (event.altKey) {
      if (!onMove || selection.cursor < 0 || (key !== 'ArrowUp' && key !== 'ArrowDown')) return;
      move(selection.cursor + (key === 'ArrowUp' ? -1 : 1));
    } else if (to !== null) {
      setSelection(event.shiftKey ? selecting.through(selection, to) : selecting.only(to));
      rows.reveal(to);
    } else if (key === 'Enter' && selection.cursor >= 0) {
      onPlay(selection.cursor);
    } else if (key === 'Delete' && onRemove && picked.length > 0) {
      onRemove(picked);
    } else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'a') {
      setSelection(selecting.all(songs.length));
    } else if (key === 'Escape' && picked.length > 0) {
      setSelection(selecting.NOTHING);
    } else {
      return;
    }
    // Taken, so the player's own keys leave it alone.
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div>
      {sort && <Header template={template} columns={columns} {...sort} />}
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            ref={rows.ref}
            role="listbox"
            aria-label={label}
            aria-multiselectable
            aria-activedescendant={selection.cursor >= 0 ? `${id}-${selection.cursor}` : undefined}
            tabIndex={0}
            data-pinned={sort ? HEADER : 0}
            onKeyDown={onKeyDown}
            onFocus={(event) => {
              // Reached with Tab: something has to be under the keyboard.
              if (selection.cursor === -1 && event.currentTarget.matches(':focus-visible')) {
                setSelection(selecting.only(0));
              }
            }}
            className="group/list relative outline-none"
            style={{ height: rows.height }}
          >
            {rows.visible.map(({ at, top, height }) => {
              const song = songs[at]!;
              return (
                <Row
                  key={`${at}:${song.path}`}
                  id={`${id}-${at}`}
                  at={at}
                  song={song}
                  top={top}
                  height={height}
                  columns={columns}
                  template={template}
                  artist={artist}
                  picked={selection.picked.has(at)}
                  cursor={selection.cursor === at}
                  playing={playingKey !== null && pathKey(song.path) === playingKey}
                  carried={reorder.from === at}
                  line={dropLine(reorder, at)}
                  onPointerDown={(event) => {
                    if (event.button === 0) {
                      setSelection(selecting.clicked(selection, at, event));
                      reorder.onPointerDown(event, at);
                    }
                  }}
                  onContextMenu={() => setSelection(selecting.pointedAt(selection, at))}
                  onPlay={() => onPlay(at)}
                />
              );
            })}
          </div>
        </ContextMenuTrigger>
        <SongMenu
          songs={picked.flatMap((at) => songs[at] ?? [])}
          onPlay={() => onPlay(picked[0] ?? 0)}
          onRemove={onRemove && (() => onRemove(picked))}
        />
      </ContextMenu>
    </div>
  );
}

interface RowProps {
  id: string;
  at: number;
  song: Song;
  top: number;
  height: number;
  columns: readonly Column[];
  template: string;
  artist: string | undefined;
  picked: boolean;
  cursor: boolean;
  playing: boolean;
  carried: boolean;
  line: 'above' | 'below' | null;
  onPointerDown: (event: React.PointerEvent) => void;
  onContextMenu: () => void;
  onPlay: () => void;
}

function Row({
  id,
  at,
  song,
  top,
  height,
  columns,
  template,
  artist,
  picked,
  cursor,
  playing,
  carried,
  line,
  onPointerDown,
  onContextMenu,
  onPlay,
}: RowProps) {
  const has = (column: Column) => columns.includes(column);
  const by = song.artist && song.artist !== artist ? song.artist : null;
  return (
    <div
      id={id}
      role="option"
      aria-selected={picked}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
      onDoubleClick={onPlay}
      className={cn(
        'group absolute inset-x-0 grid items-center gap-3 rounded-[6px] px-3 text-[13px] select-none',
        picked ? 'bg-surface-3' : 'hover:bg-surface-2',
        cursor && 'group-focus-visible/list:outline-2 group-focus-visible/list:-outline-offset-2 group-focus-visible/list:outline-accent',
        carried && 'opacity-40',
      )}
      style={{ top, height, gridTemplateColumns: template }}
    >
      {line && (
        <span
          className={cn(
            'pointer-events-none absolute inset-x-1 h-0.5 rounded-full bg-accent',
            line === 'above' ? '-top-px' : '-bottom-px',
          )}
        />
      )}
      {has('number') && (
        <span className="flex justify-end text-fg-subtle tabular-nums">
          {playing ? <PlayingMark /> : (song.track ?? at + 1)}
        </span>
      )}
      {has('sleeve') && (
        <span className="relative">
          <Artwork
            path={song.path}
            version={song.modified}
            width={96}
            className="size-9 rounded-[4px]"
          />
          {playing && (
            <span className="absolute inset-0 flex items-center justify-center rounded-[4px] bg-black/60">
              <PlayingMark />
            </span>
          )}
        </span>
      )}
      <span className="min-w-0">
        <span className={cn('block truncate', playing ? 'text-accent' : 'text-fg')}>
          {song.title}
        </span>
        {by && <span className="block truncate text-[12px] text-fg-subtle">{by}</span>}
      </span>
      {has('album') && <span className="truncate text-fg-muted">{song.album}</span>}
      {has('added') && (
        <span className="truncate text-fg-subtle">{formatAgo(song.modified * 1000)}</span>
      )}
      <span className="text-right text-fg-subtle tabular-nums">
        {song.duration > 0 && formatTime(song.duration)}
      </span>
    </div>
  );
}

function PlayingMark() {
  const paused = useIsPaused();
  return <Icon name={paused ? 'pause' : 'waves'} size={16} className="text-accent" />;
}

function Header({
  template,
  columns,
  order,
  reverse,
  onSort,
}: {
  template: string;
  columns: readonly Column[];
  order: SongOrder;
  reverse: boolean;
  onSort: (order: SongOrder) => void;
}) {
  const heading = (name: string, by: SongOrder, className?: string) => (
    <button
      type="button"
      onClick={() => onSort(by)}
      aria-label={`Sort by ${name.toLowerCase()}`}
      className={cn(
        'flex h-full items-center gap-1 truncate hover:text-fg',
        order === by && 'text-fg',
        className,
      )}
    >
      {name}
      {order === by && (
        <Icon name="submenu" size={12} className={reverse ? '-rotate-90' : 'rotate-90'} />
      )}
    </button>
  );
  return (
    <div
      className="sticky top-0 z-10 grid items-center gap-3 border-b border-line bg-surface-1 px-3 text-[12px] text-fg-subtle"
      style={{ height: HEADER, gridTemplateColumns: template }}
    >
      {columns.includes('number') && <span />}
      {columns.includes('sleeve') && <span />}
      <span className="flex h-full items-center gap-4">
        {heading('Title', 'title')}
        {heading('Artist', 'artist')}
      </span>
      {columns.includes('album') && heading('Album', 'album')}
      {columns.includes('added') && heading('Added', 'added')}
      {heading('Time', 'duration', 'justify-end')}
    </div>
  );
}
