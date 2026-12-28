import * as React from 'react';
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu';
import { Icon } from '@/components/ui/icons';
import { useRows } from '@/components/ui/scroller';
import { formatAgo, formatTime } from '@/lib/format';
import { pathKey } from '@/lib/identity';
import type { Song, SongOrder } from '@/lib/library';
import * as selecting from '@/lib/selection';
import { cn } from '@/lib/utils';
import { usePlaysStore } from '@/store/playsStore';
import { usePlayingPath } from '@/store/sessionStore';
import { Artwork } from './Artwork';
import { PlayingBars } from './PlayingBars';
import { SongMenu } from './SongMenu';
import { dropLine, useReorder } from './useReorder';

export type Column = 'number' | 'sleeve' | 'album' | 'added' | 'plays';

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
  sort?: { order: SongOrder; reverse: boolean; onSort: (order: SongOrder) => void } | undefined;
  /** Say which disc a track is on, for an album with several. */
  discs?: boolean;
  /** On a page coloured by what is playing. */
  live?: boolean;
}

const HEADER = 32;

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
  columns: wanted,
  onPlay,
  onRemove,
  onMove,
  artist,
  sort,
  discs = false,
  live = false,
}: TrackListProps) {
  const plays = usePlaysStore((state) => state.counts);
  // A column of nothing says less than no column.
  const anyPlayed = React.useMemo(() => songs.some((song) => plays[pathKey(song.path)]), [songs, plays]);
  const columns = wanted.filter((column) => column !== 'plays' || anyPlayed);
  const rowHeight = columns.includes('sleeve') ? 52 : 44;
  const heights = React.useMemo(() => songs.map(() => rowHeight), [songs, rowHeight]);
  const rows = useRows<HTMLTableSectionElement>(heights);
  const [selection, setSelection] = React.useState(selecting.NOTHING);
  const reorder = useReorder(rows.ref, (y) => Math.floor(y / rowHeight), songs.length, onMove);
  const playing = usePlayingPath();
  const playingKey = playing && pathKey(playing);
  const first = rows.visible[0];
  const last = rows.visible[rows.visible.length - 1];
  const ground = live ? 'bg-live-ground' : 'bg-base';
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
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <table
          role="grid"
          aria-label={label}
          aria-multiselectable
          aria-rowcount={songs.length + 1}
          aria-activedescendant={selection.cursor >= 0 ? `${id}-${selection.cursor}` : undefined}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={(event) => {
            // Reached with Tab: something has to be under the keyboard.
            if (selection.cursor === -1 && event.currentTarget.matches(':focus-visible')) {
              setSelection(selecting.only(0));
            }
          }}
          className="group/list w-full table-fixed border-separate border-spacing-0 outline-none"
        >
          <Header columns={columns} sort={sort} ground={ground} />
          <tbody ref={rows.ref} data-pinned={HEADER}>
            <Space height={first?.top ?? rows.height} />
            {rows.visible.map(({ at, height }) => {
              const song = songs[at]!;
              return (
                <Row
                  key={`${at}:${song.path}`}
                  id={`${id}-${at}`}
                  at={at}
                  song={song}
                  height={height}
                  columns={columns}
                  artist={artist}
                  discs={discs}
                  plays={plays[pathKey(song.path)]}
                  picked={selection.picked.has(at)}
                  cursor={selection.cursor === at}
                  playing={playingKey !== null && pathKey(song.path) === playingKey}
                  carried={reorder.from === at && reorder.to !== -1}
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
            {last && <Space height={rows.height - last.top - last.height} />}
          </tbody>
        </table>
      </ContextMenuTrigger>
      <SongMenu
        songs={picked.flatMap((at) => songs[at] ?? [])}
        onPlay={() => onPlay(picked[0] ?? 0)}
        onRemove={onRemove && (() => onRemove(picked))}
      />
    </ContextMenu>
  );
}

/** The rows that are not drawn, as the height they would have. */
const Space = ({ height }: { height: number }) =>
  height > 0 ? (
    <tr aria-hidden>
      <td className="p-0" style={{ height }} />
    </tr>
  ) : null;

interface RowProps {
  id: string;
  at: number;
  song: Song;
  height: number;
  columns: readonly Column[];
  artist: string | undefined;
  discs: boolean;
  plays: number | undefined;
  picked: boolean;
  cursor: boolean;
  playing: boolean;
  carried: boolean;
  line: 'above' | 'below' | null;
  onPointerDown: (event: React.PointerEvent) => void;
  onContextMenu: () => void;
  onPlay: () => void;
}

const NUMBER = 'text-right text-fg-muted tabular-nums';
/** Columns that go first when there is no room for them all. */
const SPARE = 'max-[759px]:hidden';

function Row({
  id,
  at,
  song,
  height,
  columns,
  artist,
  discs,
  plays,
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
  const number = song.track ?? at + 1;
  return (
    <tr
      id={id}
      aria-rowindex={at + 2}
      aria-selected={picked}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
      onDoubleClick={onPlay}
      className={cn(
        'relative select-none [&>*]:p-0 [&>*]:pr-3 [&>:first-child]:rounded-l-[6px] [&>:first-child]:pl-3 [&>:last-child]:rounded-r-[6px]',
        picked
          ? '[&>*]:bg-selected'
          : playing
            ? '[&>*]:bg-[color-mix(in_oklab,var(--cd-live)_9%,transparent)]'
            : 'hover:[&>*]:bg-hover',
        cursor &&
          'rounded-[6px] group-focus-visible/list:outline-2 group-focus-visible/list:-outline-offset-2 group-focus-visible/list:outline-accent',
        carried && 'opacity-40',
      )}
      style={{ height }}
    >
      {has('number') && (
        <td className="text-fg-muted tabular-nums">
          {playing ? <PlayingBars /> : discs ? `${song.disc ?? 1}.${number}` : number}
        </td>
      )}
      {has('sleeve') && (
        <td>
          <span className="relative block size-10">
            <Artwork path={song.path} version={song.modified} width={96} className="size-10 rounded-[3px]" />
            {playing && (
              <span className="absolute inset-0 grid place-items-center rounded-[3px] bg-black/60">
                <PlayingBars />
              </span>
            )}
          </span>
        </td>
      )}
      <th scope="row" className="text-left font-normal">
        <bdi
          className={cn(
            'block truncate text-[14px] transition-colors duration-[360ms]',
            playing ? 'font-semibold text-live' : 'text-fg',
          )}
        >
          {song.title}
        </bdi>
        {by && <bdi className="block truncate text-[12px] text-fg-muted">{by}</bdi>}
        {line && (
          <span
            className={cn(
              'pointer-events-none absolute inset-x-1 h-0.5 rounded-full bg-accent',
              line === 'above' ? '-top-px' : '-bottom-px',
            )}
          />
        )}
      </th>
      {has('album') && (
        <td className={cn('text-fg-muted', SPARE)}>
          <bdi className="block truncate">{song.album}</bdi>
        </td>
      )}
      {has('added') && (
        <td className={cn('truncate text-fg-muted', SPARE)}>{formatAgo(song.added * 1000)}</td>
      )}
      {has('plays') && <td className={cn(NUMBER, SPARE)}>{plays?.toLocaleString()}</td>}
      <td className={NUMBER}>{song.duration > 0 && formatTime(song.duration)}</td>
    </tr>
  );
}

function Header({
  columns,
  sort,
  ground,
}: {
  columns: readonly Column[];
  sort: TrackListProps['sort'];
  ground: string;
}) {
  const has = (column: Column) => columns.includes(column);
  const heading = (name: string, by: SongOrder, right = false) => {
    if (!sort) return name;
    const on = sort.order === by;
    return (
      <button
        type="button"
        onClick={() => sort.onSort(by)}
        aria-label={`Sort by ${name.toLowerCase()}`}
        className={cn('inline-flex items-center gap-1 rounded-[4px] hover:text-fg', on && 'text-fg', right && 'flex-row-reverse')}
      >
        {name}
        {on && <Icon name="submenu" size={12} className={sort.reverse ? '-rotate-90' : 'rotate-90'} />}
      </button>
    );
  };
  const numbers = has('album') ? 'w-[76px]' : 'w-[14%] min-w-16';
  return (
    <thead
      className={cn(
        'sticky top-0 z-10 text-[12px] text-fg-subtle transition-colors duration-[360ms]',
        '[&_th]:border-b [&_th]:border-line [&_th]:p-0 [&_th]:pr-3 [&_th]:text-left [&_th]:font-normal [&_th:first-child]:pl-3',
        ground,
      )}
    >
      <tr style={{ height: HEADER }}>
        {has('number') && <th scope="col" className="w-[7%] min-w-12">#</th>}
        {has('sleeve') && <td className="w-[64px] border-b border-line" />}
        <th scope="col">
          <span className="flex items-center gap-4">
            {heading('Title', 'title')}
            {sort && heading('Artist', 'artist')}
          </span>
        </th>
        {has('album') && <th scope="col" className={cn('w-[30%]', SPARE)}>{heading('Album', 'album')}</th>}
        {has('added') && <th scope="col" className={cn('w-[120px]', SPARE)}>{heading('Added', 'added')}</th>}
        {has('plays') && <th scope="col" className={cn(numbers, SPARE, '!text-right')}>Plays</th>}
        <th scope="col" className={cn(numbers, '!text-right')}>{heading('Length', 'duration', true)}</th>
      </tr>
    </thead>
  );
}
