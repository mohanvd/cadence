import * as React from 'react';
import { Artwork } from '@/components/library/Artwork';
import { showInExplorer, SongMenu } from '@/components/library/SongMenu';
import { dropLine, useReorder } from '@/components/library/useReorder';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Scroller, useRows } from '@/components/ui/scroller';
import { nameOf, pathKey, stemOf } from '@/lib/identity';
import { upcoming } from '@/lib/queue';
import { cn } from '@/lib/utils';
import { useLibraryStore } from '@/store/libraryStore';
import { useSession } from '@/store/sessionStore';
import { WindowButtons } from './WindowButtons';

const ROW = 52;
const LABEL = 40;

/**
 * What plays next, in the order it will.
 *
 * Beside the page where there is room, and then it reaches the top corner and
 * holds the window's buttons. In a narrow window it lies over the page.
 */
export function Queue({ docked, buttons = docked, onClose, className }: {
  docked: boolean;
  /** The window's buttons. Full screen has none. */
  buttons?: boolean;
  onClose: () => void;
  className?: string;
}) {
  const queue = useSession((state) => state.queue);
  const { clearUpcoming } = useSession.getState();
  const next = upcoming(queue);

  return (
    <aside
      aria-label="Up next"
      onKeyDown={(event) => {
        if (docked || event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
      className={cn(
        'flex w-[var(--cd-queue)] shrink-0 flex-col bg-live-panel transition-colors duration-[360ms] select-none',
        !docked && 'absolute top-[var(--cd-titlebar)] right-2 bottom-2 z-30 max-w-[calc(100%-16px)] rounded-[10px] shadow-[var(--cd-lift-4)]',
        className,
      )}
    >
      <div className="flex h-[var(--cd-titlebar)] shrink-0 items-center" data-tauri-drag-region={docked || undefined}>
        <h2 className="pointer-events-none pl-5 text-[13px] font-semibold text-fg">Up next</h2>
        {next.length > 0 && (
          <button
            type="button"
            onClick={clearUpcoming}
            className="ml-2 rounded-[4px] px-1.5 py-0.5 text-[12px] text-fg-muted hover:bg-hover hover:text-fg"
          >
            Clear
          </button>
        )}
        {docked && buttons && <WindowButtons className="ml-auto" />}
      </div>
      {next.length === 0 ? (
        <p className="px-5 text-fg-muted">Nothing after this</p>
      ) : (
        <div className="min-h-0 flex-1">
          <Scroller place="queue" className="pb-3 pl-3 [scrollbar-gutter:stable]">
            <Upcoming />
          </Scroller>
        </div>
      )}
    </aside>
  );
}

function Upcoming() {
  const queue = useSession((state) => state.queue);
  const label = useSession((state) => state.label);
  const { jump, removeAt, moveUpcoming } = useSession.getState();

  /* What the list brought comes first and says nothing. A heading marks where
     somebody's own additions begin, and where the list goes on after them. */
  const lines = React.useMemo(() => {
    const built: ({ heading: string } | { at: number; place: number })[] = [];
    let own = false;
    upcoming(queue).forEach((at, place) => {
      if (queue.own[at] !== own) {
        own = !own;
        built.push({ heading: own ? 'Added by you' : label ? `From ${label}` : 'Then' });
      }
      built.push({ at, place });
    });
    return built;
  }, [queue, label]);
  const heights = React.useMemo(
    () => lines.map((line) => ('heading' in line ? LABEL : ROW)),
    [lines],
  );
  const rows = useRows(heights);
  const count = lines.filter((line) => 'at' in line).length;
  const placeAt = (y: number) => {
    let top = 0;
    let place = 0;
    for (const line of lines) {
      top += 'heading' in line ? LABEL : ROW;
      if ('place' in line) place = line.place;
      if (y < top) break;
    }
    return place;
  };
  const reorder = useReorder(rows.ref, placeAt, count, moveUpcoming);

  const focusLine = (line: number) => {
    rows.reveal(line);
    window.requestAnimationFrame(() =>
      rows.ref.current?.querySelector<HTMLElement>(`[data-line="${line}"] button`)?.focus(),
    );
  };
  const onKeyDown = (event: React.KeyboardEvent, line: number, at: number, place: number) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Delete') {
      removeAt(at);
      focusLine(Math.min(line, lines.length - 2));
    } else if (by && event.altKey) {
      if (place + by < 0 || place + by >= count) return;
      moveUpcoming(place, place + by);
      focusLine(line + by);
    } else if (by) {
      const isHeading = (at: number) => 'heading' in (lines[at] ?? {});
      const to = isHeading(line + by) ? line + by * 2 : line + by;
      if (lines[to]) focusLine(to);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div ref={rows.ref} role="list" className="relative" style={{ height: rows.height }}>
      {rows.visible.map(({ at: line, top, height }) => {
        const entry = lines[line]!;
        if ('heading' in entry) {
          return (
            <h3
              key={`heading:${line}`}
              className="absolute inset-x-0 truncate px-2 pt-[18px] text-[12px] text-fg-muted"
              style={{ top, height }}
            >
              <bdi>{entry.heading}</bdi>
            </h3>
          );
        }
        const { at, place } = entry;
        const edge = dropLine(reorder, place);
        return (
          <div
            key={`${at}:${queue.items[at]}`}
            role="listitem"
            data-line={line}
            className={cn('absolute inset-x-0', reorder.from === place && reorder.to !== -1 && 'opacity-40')}
            style={{ top, height }}
          >
            {edge && (
              <span
                className={cn('absolute inset-x-1 h-0.5 rounded-full bg-accent', edge === 'above' ? '-top-px' : '-bottom-px')}
              />
            )}
            <Entry
              path={queue.items[at]!}
              onPlay={() => jump(at)}
              onRemove={() => removeAt(at)}
              onPointerDown={(event) => reorder.onPointerDown(event, place)}
              onKeyDown={(event) => onKeyDown(event, line, at, place)}
            />
          </div>
        );
      })}
    </div>
  );
}

function Entry({
  path,
  onPlay,
  onRemove,
  onPointerDown,
  onKeyDown,
}: {
  path: string;
  onPlay: () => void;
  onRemove: () => void;
  onPointerDown: (event: React.PointerEvent) => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
}) {
  const song = useLibraryStore((state) => state.songAt.get(pathKey(path)));
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          onClick={onPlay}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          className="flex h-[52px] w-full items-center gap-3 rounded-[6px] px-2 text-left transition-colors duration-[120ms] outline-offset-[-2px] hover:bg-hover"
        >
          <Artwork path={path} version={song?.modified} width={96} className="size-10 rounded-[3px]" />
          <span className="min-w-0">
            <bdi className="block truncate text-fg">{song?.title ?? stemOf(nameOf(path))}</bdi>
            {song?.artist && (
              <bdi className="block truncate text-[12px] text-fg-muted">{song.artist}</bdi>
            )}
          </span>
        </button>
      </ContextMenuTrigger>
      {song ? (
        <SongMenu songs={[song]} onPlay={onPlay} onRemove={onRemove} />
      ) : (
        <ContextMenuContent>
          <ContextMenuItem icon="play" onSelect={onPlay}>Play</ContextMenuItem>
          <ContextMenuItem icon="reveal" onSelect={() => void showInExplorer(path)}>
            Show in Explorer
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem icon="playlistRemove" shortcut="Del" onSelect={onRemove}>
            Remove from this list
          </ContextMenuItem>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
