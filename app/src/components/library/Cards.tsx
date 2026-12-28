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
import { formatTime } from '@/lib/format';
import { progressOf, type Entry } from '@/lib/history';
import { pathKey } from '@/lib/identity';
import type { Album } from '@/lib/library';
import { cn } from '@/lib/utils';
import { qualityOf, titleOf, type Video } from '@/lib/videos';
import { useHistoryStore } from '@/store/historyStore';
import { useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { Artwork, Still } from './Artwork';
import { showInExplorer, SongMenu } from './SongMenu';

export type Shape = 'square' | 'wide';

const GAP = 20;
const NARROWEST: Record<Shape, number> = { square: 152, wide: 212 };
/* Under the picture: two lines of text and the space around them. */
const CAPTION = 56;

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
                className="absolute inset-x-0 truncate pt-2 text-[14px] font-semibold text-fg"
                style={{ top }}
              >
                {line.title}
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

/** Move the focus from card to card. */
function walk(event: React.KeyboardEvent<HTMLElement>, columns: number) {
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

/** One line of cards, and only as many as fit. The rest are a click away. */
export function CardRow<T>({
  title,
  items,
  shape,
  keyOf,
  onAll,
  children,
}: {
  title: string;
  items: readonly T[];
  shape: Shape;
  keyOf: (item: T) => string;
  onAll?: (() => void) | undefined;
  children: (item: T) => React.ReactNode;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const { columns } = layoutOf(shape, width);
  if (items.length === 0) return null;
  return (
    <section className="mt-8 first:mt-0" onKeyDown={(event) => walk(event, columns)}>
      <div className="mb-3 flex h-6 items-center justify-between">
        <h2 className="text-[14px] font-semibold text-fg">{title}</h2>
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
  badge,
  onOpen,
  onPlay,
}: {
  name: string;
  under?: React.ReactNode;
  picture: React.ReactNode;
  shape: Shape;
  progress?: number;
  badge?: string;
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
        className="block w-full min-w-0 rounded-[8px] text-left outline-offset-4"
      >
        <span
          className={cn(
            'relative block overflow-hidden rounded-[8px] transition-[filter] duration-150 group-hover/card:brightness-110',
            shape === 'wide' ? 'aspect-video' : 'aspect-square',
          )}
        >
          {picture}
          {badge && (
            <span className="absolute right-1.5 bottom-1.5 rounded-[4px] bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">
              {badge}
            </span>
          )}
          {progress > 0 && (
            <span className="absolute inset-x-0 bottom-0 h-[3px] bg-black/60">
              <span className="block h-full bg-accent" style={{ width: `${progress * 100}%` }} />
            </span>
          )}
        </span>
        <span className="mt-2 block truncate text-[13px] font-medium text-fg">{name}</span>
        <span className="mt-0.5 block truncate text-[12px] text-fg-subtle">{under}&nbsp;</span>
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

export function AlbumCard({ album, by = true }: { album: Album; by?: boolean }) {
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
            under={by ? album.artist : album.year}
            shape="square"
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

/** Far enough in to be past the logos. */
const stillAt = (duration: number) => (duration > 0 ? duration * 0.2 : 5);

/** A film in the library. The rest of its folder plays after it. */
export function VideoCard({ video }: { video: Video }) {
  const entry = useHistoryStore((state) =>
    state.entries.find((candidate) => candidate.key === pathKey(video.path)),
  );
  return (
    <FilmCard
      path={video.path}
      name={titleOf(video.file)}
      duration={video.duration}
      version={video.modified}
      under={qualityOf(video)}
      entry={entry}
    />
  );
}

/** A film from the history, which may be in no watched folder at all. */
export function RecentCard({ entry }: { entry: Entry }) {
  const left = entry.duration - entry.position;
  return (
    <FilmCard
      path={entry.path ?? null}
      name={titleOf(entry.name)}
      duration={entry.duration}
      entry={entry}
      under={entry.position > 0 && left > 0 ? `${Math.max(Math.round(left / 60), 1)} min left` : ''}
    />
  );
}

function FilmCard({
  path,
  name,
  duration,
  version,
  under,
  entry,
}: {
  path: string | null;
  name: string;
  duration: number;
  version?: number;
  under: string;
  entry: Entry | undefined;
}) {
  const { rewind, remove } = useHistoryStore.getState();
  const play = () => {
    if (path) useSession.getState().openPath(path);
    else if (entry?.url) useSession.getState().openUrl(entry.url);
  };
  const progress = progressOf(entry);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="min-w-0">
          <Card
            name={name}
            under={under}
            shape="wide"
            progress={progress}
            badge={duration > 0 ? formatTime(duration) : ''}
            picture={
              <Still
                path={path}
                version={version}
                at={entry && entry.position > 0 ? entry.position : stillAt(duration)}
                className="size-full"
              />
            }
            onOpen={play}
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem icon="play" onSelect={play}>
          {progress > 0 ? 'Continue' : 'Play'}
        </ContextMenuItem>
        {entry && progress > 0 && (
          <ContextMenuItem
            icon="rewind"
            onSelect={() => {
              rewind(entry.key);
              play();
            }}
          >
            Play from the start
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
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
