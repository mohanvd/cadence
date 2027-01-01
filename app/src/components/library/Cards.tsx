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
import { cn } from '@/lib/utils';
import { titleOf, type Shelf, type Video } from '@/lib/videos';
import { useHistoryStore } from '@/store/historyStore';
import { useSession } from '@/store/sessionStore';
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

/** How much has been watched, along the bottom of a picture. */
export function Progress({ value, height = 3 }: { value: number; height?: number }) {
  if (value <= 0) return null;
  return (
    <span className="absolute inset-x-0 bottom-0 block bg-white/25" style={{ height }}>
      <span className="block h-full bg-accent" style={{ width: `${value * 100}%` }} />
    </span>
  );
}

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

/** A picture with a name under it. Opening and playing are two different buttons. */
function Card({
  name,
  under,
  picture,
  shape,
  progress = 0,
  onOpen,
  onPlay,
}: {
  name: string;
  under?: React.ReactNode;
  picture: React.ReactNode;
  shape: Shape;
  progress?: number;
  onOpen: () => void;
  /** Left out where opening is playing. */
  onPlay?: () => void;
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
            shape === 'wide' ? 'aspect-video rounded-[6px]' : 'aspect-square rounded-[4px]',
          )}
        >
          {picture}
          <Progress value={progress} />
        </span>
        <bdi className="mt-2 block truncate font-semibold text-fg">{name}</bdi>
        {under && <span className="block truncate text-fg-muted tabular-nums"><bdi>{under}</bdi></span>}
      </button>
      {onPlay && (
        <button
          type="button"
          tabIndex={-1}
          onClick={onPlay}
          aria-label={`Play ${name}`}
          className="absolute top-0 right-0 flex aspect-square w-full items-end justify-end p-2 opacity-0 transition-opacity duration-150 group-hover/card:opacity-100 pointer-events-none"
        >
          <span className="pointer-events-auto flex size-9 items-center justify-center rounded-full bg-fg text-[color:var(--color-base)] shadow-[var(--shadow-control)] hover:bg-white">
            <Icon name="play" size={22} />
          </span>
        </button>
      )}
    </div>
  );
}

export function AlbumCard({ album, under, wide = false }: {
  album: Album;
  under?: React.ReactNode;
  /** Among films, where every picture has their shape. */
  wide?: boolean;
}) {
  const visit = useViewStore((state) => state.visit);
  const play = () =>
    useSession.getState().playList(album.songs.map((song) => song.path), 0, album.title);
  const cover = album.songs.find((song) => song.path === album.cover);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0">
          <Card
            name={album.title}
            under={under}
            shape={wide ? 'wide' : 'square'}
            picture={
              <Artwork
                path={album.cover}
                version={cover?.modified}
                width={400}
                className="size-full"
              />
            }
            onOpen={() => visit('albums', album.id)}
            onPlay={play}
          />
        </div>
      </ContextMenuTrigger>
      <SongMenu songs={album.songs} onPlay={play} places={false} />
    </ContextMenu>
  );
}

/** An artist, by the sleeve of their newest album. */
export function ArtistCard({ artist }: { artist: Artist }) {
  const cover = artist.albums[0]!.cover;
  const play = () =>
    useSession.getState().playList(artist.songs.map((song) => song.path), 0, artist.name);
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
            onPlay={play}
          />
        </div>
      </ContextMenuTrigger>
      <SongMenu songs={artist.songs} onPlay={play} places={false} />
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
