import * as React from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Icon } from '@/components/ui/icons';
import { useRows, useWidth } from '@/components/ui/scroller';
import { count, formatLength } from '@/lib/format';
import { progressOf, type Entry } from '@/lib/history';
import { pathKey } from '@/lib/identity';
import type { Album, Artist } from '@/lib/library';
import { listOf } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { titleOf, type Shelf, type Video } from '@/lib/videos';
import { useHistoryStore } from '@/store/historyStore';
import { useIsListPlaying, useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { Artwork, Still } from './Artwork';
import { showInExplorer, SongMenu } from './SongMenu';

export type Shape = 'square' | 'wide';

const GAP = 16;
const NARROWEST: Record<Shape, number> = { square: 122, wide: 190 };
/* Under the picture: two lines of text and the space around them. */
const CAPTION = 50;

export interface Layout {
  columns: number;
  rowHeight: number;
}

export function layoutOf(shape: Shape, width: number): Layout {
  const columns = Math.max(Math.floor((width + GAP) / (NARROWEST[shape] + GAP)), 1);
  const cell = (width - GAP * (columns - 1)) / columns;
  return { columns, rowHeight: cell * (shape === 'wide' ? 9 / 16 : 1) + CAPTION + GAP };
}

export type Group<T> = { title?: string | undefined; items: readonly T[] };

const TITLE = 44;

/**
 * Cards in as many columns as fit, drawing only the rows on screen.
 *
 * Arrow keys walk the grid in two directions, since that is what it looks like.
 */
export function CardGrid<T>({
  groups,
  shape,
  keyOf,
  children,
}: {
  groups: readonly Group<T>[];
  shape: Shape;
  keyOf: (item: T) => string;
  children: (item: T) => React.ReactNode;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const { columns, rowHeight } = layoutOf(shape, width);

  const lines = React.useMemo(() => {
    const built: ({ title: string } | { items: readonly T[] })[] = [];
    for (const group of groups) {
      if (group.title) built.push({ title: group.title });
      for (let at = 0; at < group.items.length; at += columns) {
        built.push({ items: group.items.slice(at, at + columns) });
      }
    }
    return built;
  }, [groups, columns]);
  const heights = React.useMemo(
    () => lines.map((line) => ('title' in line ? TITLE : rowHeight)),
    [lines, rowHeight],
  );
  const rows = useRows(heights);

  return (
    <div ref={box} onKeyDown={(event) => walk(event, columns)}>
      <div ref={rows.ref} className="relative" style={{ height: rows.height }}>
        {width > 0 &&
          rows.visible.map(({ at, top }) => {
            const line = lines[at]!;
            return 'title' in line ? (
              <h2
                key={`title:${line.title}:${at}`}
                className="absolute inset-x-0 truncate pt-2 text-[15px] font-semibold text-fg"
                style={{ top }}
              >
                <bdi>{line.title}</bdi>
              </h2>
            ) : (
              <div
                key={at}
                className="absolute inset-x-0 grid"
                style={{ top, gap: GAP, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
              >
                {line.items.map((item) => (
                  <React.Fragment key={keyOf(item)}>{children(item)}</React.Fragment>
                ))}
              </div>
            );
          })}
      </div>
    </div>
  );
}

/**
 * How much has been watched, beside the words that say how long it is. Never on
 * the picture: a bar along the bottom of one is the player of a web page.
 */
export const Meter = ({ value }: { value: number }) =>
  value > 0 ? (
    <span aria-hidden className="block h-1 w-14 shrink-0 overflow-hidden rounded-full bg-fg/15">
      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(value * 100, 7)}%` }} />
    </span>
  ) : null;

/** Move the focus from card to card. */
export function walk(event: React.KeyboardEvent<HTMLElement>, columns: number) {
  const by = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: columns,
    ArrowUp: -columns,
  }[event.key];
  if (by === undefined || !(event.target instanceof HTMLElement)) return;
  const cards = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card]')];
  const at = cards.indexOf(event.target);
  if (at === -1) return;
  event.preventDefault();
  event.stopPropagation();
  cards[Math.min(Math.max(at + by, 0), cards.length - 1)]?.focus();
}

interface CardRowProps<T> {
  title: string;
  items: readonly T[];
  shape: Shape;
  keyOf: (item: T) => string;
  onAll?: (() => void) | undefined;
  children: (item: T) => React.ReactNode;
}

/** One line of cards, and only as many as fit. Nothing at all when there are none. */
export const CardRow = <T,>(props: CardRowProps<T>) =>
  // Apart from the row itself, which measures its width once, when it is first drawn.
  props.items.length > 0 ? <FilledRow {...props} /> : null;

function FilledRow<T>({
  title,
  items,
  shape,
  keyOf,
  onAll,
  children,
}: CardRowProps<T>) {
  const [box, width] = useWidth<HTMLDivElement>();
  const { columns } = layoutOf(shape, width);
  return (
    <section aria-label={title} onKeyDown={(event) => walk(event, columns)}>
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        {onAll && items.length > columns && (
          <button
            type="button"
            onClick={onAll}
            className="rounded-[4px] text-[12px] text-fg-muted hover:text-fg"
          >
            Show all
          </button>
        )}
      </div>
      <div
        ref={box}
        className="grid"
        style={{ gap: GAP, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {width > 0 &&
          items.slice(0, columns).map((item) => (
            <React.Fragment key={keyOf(item)}>{children(item)}</React.Fragment>
          ))}
      </div>
    </section>
  );
}

const SHAPE: Record<Shape, string> = {
  wide: 'aspect-video rounded-[6px]',
  square: 'aspect-square rounded-[4px]',
};

/** A picture with a name under it. Opening and playing are two different buttons. */
function Card({
  name,
  under,
  picture,
  shape,
  progress = 0,
  onOpen,
  onPlay,
  playing = false,
}: {
  name: string;
  under?: React.ReactNode;
  picture: React.ReactNode;
  shape: Shape;
  progress?: number;
  onOpen: () => void;
  /** Left out where opening is playing. */
  onPlay?: () => void;
  /** It is what is playing, and the button pauses it. */
  playing?: boolean;
}) {
  return (
    <div className="group/card relative min-w-0">
      <button
        type="button"
        data-card
        onClick={onOpen}
        className="block w-full min-w-0 rounded-[6px] text-left"
      >
        <span
          className={cn(
            'relative block overflow-hidden transition-[filter] duration-[120ms] group-hover/card:brightness-110',
            SHAPE[shape],
          )}
        >
          {picture}
        </span>
        <bdi className="mt-2 block truncate font-semibold text-fg">{name}</bdi>
        {under && (
          <span className="flex items-center gap-2.5 text-fg-muted tabular-nums">
            <Meter value={progress} />
            <bdi className="min-w-0 truncate">{under}</bdi>
          </span>
        )}
      </button>
      {/* Over the picture and the same shape as it, so the button is in its
          corner whether the card is a sleeve or as wide as a film. Beside the
          card's own button and not in it: a button cannot hold another. */}
      {onPlay && (
        <span className={cn('pointer-events-none absolute inset-x-0 top-0', SHAPE[shape])}>
          <button
            type="button"
            tabIndex={-1}
            onClick={onPlay}
            aria-label={`${playing ? 'Pause' : 'Play'} ${name}`}
            className={cn(
              'pointer-events-auto absolute right-2.5 bottom-2.5 grid size-10 place-items-center rounded-full bg-accent text-accent-fg shadow-[0_8px_20px_rgb(0_0_0/.45)]',
              'transition-[opacity,translate,background-color] duration-200 ease-[var(--ease-out-quint)] hover:bg-accent-hover',
              // While it is playing it stays, because then it also says so.
              !playing && 'translate-y-2 opacity-0 group-hover/card:translate-y-0 group-hover/card:opacity-100',
            )}
          >
            <Icon name={playing ? 'pause' : 'play'} size={20} />
          </button>
        </span>
      )}
    </div>
  );
}

export function AlbumCard({ album, under }: { album: Album; under?: React.ReactNode }) {
  const visit = useViewStore((state) => state.visit);
  const list = listOf('albums', album.id);
  const playing = useIsListPlaying(list);
  const paths = () => album.songs.map((song) => song.path);
  const cover = album.songs.find((song) => song.path === album.cover);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0">
          <Card
            name={album.title}
            under={under}
            shape="square"
            picture={<Artwork path={album.cover} version={cover?.modified} width={400} className="size-full" />}
            onOpen={() => visit('albums', album.id)}
            onPlay={() => useSession.getState().playAll(paths(), album.title, list)}
            playing={playing}
          />
        </div>
      </ContextMenuTrigger>
      <SongMenu
        songs={album.songs}
        onPlay={() => useSession.getState().playList(paths(), 0, album.title, list)}
        places={false}
      />
    </ContextMenu>
  );
}

/** An artist, by the sleeve of their newest album. */
export function ArtistCard({ artist }: { artist: Artist }) {
  const cover = artist.albums[0]!.cover;
  const list = listOf('artists', artist.name);
  const playing = useIsListPlaying(list);
  const paths = () => artist.songs.map((song) => song.path);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0">
          <Card
            name={artist.name}
            under={count(artist.albums.length, 'album')}
            shape="square"
            picture={<Artwork path={cover} width={400} className="size-full" />}
            onOpen={() => useViewStore.getState().visit('artists', artist.name)}
            onPlay={() => useSession.getState().playAll(paths(), artist.name, list)}
            playing={playing}
          />
        </div>
      </ContextMenuTrigger>
      <SongMenu
        songs={artist.songs}
        onPlay={() => useSession.getState().playList(paths(), 0, artist.name, list)}
        places={false}
      />
    </ContextMenu>
  );
}

/** Far enough in to be past the logos. */
export const stillAt = (duration: number) => (duration > 0 ? duration * 0.2 : 5);

/** What the history has on a file. */
export const useEntry = (path: string | null) =>
  useHistoryStore((state) =>
    path ? state.entries.find((entry) => entry.key === pathKey(path)) : undefined,
  );

/** A film in the library. The rest of its folder plays after it. */
export function VideoCard({ video }: { video: Video }) {
  const entry = useEntry(video.path);
  const play = () => useSession.getState().openPath(video.path);
  return (
    <FilmMenu path={video.path} entry={entry} onPlay={play}>
      <Card
        name={titleOf(video.file)}
        under={formatLength(video.duration)}
        shape="wide"
        progress={progressOf(entry)}
        picture={
          <Still
            path={video.path}
            version={video.modified}
            at={entry && entry.position > 0 ? entry.position : stillAt(video.duration)}
            className="size-full"
          />
        }
        onOpen={play}
      />
    </FilmMenu>
  );
}

/** A series or a course, as one card. Opening it shows what is in it. */
export function ShelfCard({ shelf, section, under }: {
  shelf: Shelf;
  section: 'series' | 'courses';
  under?: string;
}) {
  const first = shelf.videos[0]!;
  return (
    <Card
      name={shelf.name}
      under={under ?? count(shelf.videos.length, section === 'series' ? 'episode' : 'lesson')}
      shape="wide"
      picture={
        <Still path={first.path} version={first.modified} at={stillAt(first.duration)} className="size-full" />
      }
      onOpen={() => useViewStore.getState().visit(section, shelf.id)}
    />
  );
}

/** What can be done with a film, wherever it is shown. */
export function FilmMenu({ path, entry, onPlay, children }: {
  path: string | null;
  entry: Entry | undefined;
  onPlay: () => void;
  children: React.ReactNode;
}) {
  const { rewind, remove } = useHistoryStore.getState();
  const partway = progressOf(entry) > 0;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0">{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem icon="play" onSelect={onPlay}>
          {partway ? 'Continue' : 'Play'}
        </ContextMenuItem>
        {entry && partway && (
          <ContextMenuItem
            icon="rewind"
            onSelect={() => {
              rewind(entry.key);
              onPlay();
            }}
          >
            Play from the start
          </ContextMenuItem>
        )}
        {(path || entry) && <ContextMenuSeparator />}
        {path && (
          <ContextMenuItem icon="reveal" onSelect={() => void showInExplorer(path)}>
            Show in Explorer
          </ContextMenuItem>
        )}
        {entry && (
          <ContextMenuItem icon="close" onSelect={() => remove(entry.key)}>
            Remove from history
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
