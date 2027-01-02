import * as React from 'react';
import { createPortal } from 'react-dom';
import { Artwork, Still } from '@/components/library/Artwork';
import { stillAt } from '@/components/library/Cards';
import { Icon } from '@/components/ui/icons';
import { choose, commands, everything, type Find } from '@/features/finds';
import { apart, count, timeLeft } from '@/lib/format';
import type { Entry } from '@/lib/history';
import { pathKey } from '@/lib/identity';
import { episodeName, lessonTitle } from '@/lib/kinds';
import { indexOf, linkIn, searchAll } from '@/lib/search';
import { cn } from '@/lib/utils';
import { titleOf } from '@/lib/videos';
import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { usePlaylistStore } from '@/store/playlistStore';
import { isMusic, useSession } from '@/store/sessionStore';
import { useSpeedIn } from '@/store/speedStore';
import { useViewStore } from '@/store/viewStore';

/** The most of any one kind: enough to choose from, few enough to read. */
const EACH = 6;

const close = () => useViewStore.getState().setSearch(false);

/**
 * Everything by its name, over whatever is open.
 *
 * The keyboard never leaves the field: the arrows move through the list while
 * the typing goes on, which is what a screen reader is told as well.
 */
export function Search() {
  const [text, setText] = React.useState('');
  const query = React.useDeferredValue(text);
  const [chosen, setChosen] = React.useState(0);
  const library = useLibraryStore();
  const lists = usePlaylistStore((state) => state.lists);
  const entries = useHistoryStore((state) => state.entries);
  const music = useSession((state) => isMusic(state.source));
  const listening = useViewStore((state) => state.view.player);
  const field = React.useRef<HTMLInputElement>(null);
  const list = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  // Full screen draws nothing outside the element that fills it.
  const [container] = React.useState(() => {
    const filling = document.fullscreenElement;
    return filling && filling !== document.documentElement ? filling : document.body;
  });

  const shelves = React.useMemo(() => {
    const link = linkIn(query);
    if (link) {
      const find: Find = { kind: 'link', key: 'link', link, index: indexOf(link) };
      return [{ title: 'Link', entries: [find] }];
    }
    if (!query.trim()) return [{ title: 'Commands', entries: commands() }];
    return searchAll(everything(library, lists), query, EACH);
  }, [query, library, lists]);
  const finds = shelves.flatMap((shelf) => shelf.entries);
  const at = Math.min(chosen, finds.length - 1);
  const known = React.useMemo(() => new Map(entries.map((entry) => [entry.key, entry])), [entries]);

  React.useEffect(() => {
    const before = document.activeElement;
    field.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  React.useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at, finds.length]);

  const pick = (find: Find | undefined) => {
    if (!find) return;
    close();
    choose(find);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    // A letter being composed belongs to whatever is composing it.
    if (event.nativeEvent.isComposing) return;
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (by) setChosen((at + by + finds.length) % Math.max(finds.length, 1));
    else if (event.key === 'Enter') pick(finds[at]);
    else if (event.key === 'Escape') close();
    else if (event.key !== 'Tab') return;
    event.preventDefault();
    event.stopPropagation();
  };

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-[250] bg-base/70 animate-in fade-in-0 duration-[120ms]',
        // What is playing can still be paused.
        music && !listening && 'bottom-[var(--cd-transport-height)]',
      )}
      onMouseDown={close}
    >
      <div
        role="dialog"
        aria-label="Search"
        aria-modal="true"
        onMouseDown={(event) => {
          event.stopPropagation();
          // The field keeps the keyboard, wherever in here is pressed.
          if (event.target !== field.current) event.preventDefault();
        }}
        onKeyDown={onKeyDown}
        className="absolute top-[72px] left-1/2 flex max-h-[min(617px,calc(100%-88px))] w-[min(680px,calc(100%-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-[12px] bg-surface-2 shadow-[0_28px_80px_rgb(0_0_0/.6)] max-[899px]:top-12 max-[899px]:max-h-[calc(100%-56px)]"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-[18px]">
          <Icon name="search" size={18} className="shrink-0 text-fg-muted" />
          <input
            ref={field}
            type="text"
            role="combobox"
            dir="auto"
            autoComplete="off"
            spellCheck={false}
            aria-label="Search films, songs, lessons and commands"
            aria-expanded={finds.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={finds[at] && `${id}-${at}`}
            placeholder="Films, songs, lessons, commands"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setChosen(0);
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-[18px] text-fg outline-none placeholder:text-fg-subtle"
          />
          <button type="button" tabIndex={-1} onClick={close} aria-label="Close search" className="text-[12px] text-fg-muted hover:text-fg">
            Esc
          </button>
        </div>
        <div ref={list} id={`${id}-list`} role="listbox" aria-label="Results" className="min-h-0 overflow-y-auto p-2">
          {finds.length === 0 && (
            <p role="status" className="px-2.5 py-6 text-center text-fg-muted">
              Nothing by that name
            </p>
          )}
          {shelves.map((shelf, order) => {
            const before = shelves.slice(0, order).reduce((sum, other) => sum + other.entries.length, 0);
            return (
              <div key={shelf.title} role="group" aria-label={shelf.title}>
                <div aria-hidden className="px-2.5 pt-2.5 pb-1.5 text-[12px] text-fg-muted">
                  {shelf.title}
                </div>
                {shelf.entries.map((find, index) => (
                  <Row
                    key={find.key}
                    id={`${id}-${before + index}`}
                    find={find}
                    entry={'video' in find ? known.get(pathKey(find.video.path)) : undefined}
                    chosen={before + index === at}
                    // Moved, not entered: a list that scrolls under a resting mouse chooses nothing.
                    onPoint={() => setChosen(before + index)}
                    onPick={() => pick(find)}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    container,
  );
}

function Row({ id, find, entry, chosen, onPoint, onPick }: {
  id: string;
  find: Find;
  entry: Entry | undefined;
  chosen: boolean;
  onPoint: () => void;
  onPick: () => void;
}) {
  const { title, under } = useWords(find, entry);
  return (
    <div
      id={id}
      role="option"
      aria-selected={chosen}
      onMouseMove={chosen ? undefined : onPoint}
      onClick={onPick}
      className={cn('flex cursor-default items-center gap-3.5 rounded-[8px] px-2.5 py-[7px] text-left', chosen && 'bg-surface-3')}
    >
      <Picture find={find} entry={entry} />
      <span className="min-w-0 flex-1">
        <bdi className="block truncate text-[14px] font-semibold text-fg">{title}</bdi>
        {under && <bdi className="block truncate text-fg-muted tabular-nums">{under}</bdi>}
      </span>
      {find.kind === 'command' && find.hint && (
        <span className="shrink-0 text-[12px] text-fg-muted">{find.hint}</span>
      )}
    </div>
  );
}

function Picture({ find, entry }: { find: Find; entry: Entry | undefined }) {
  const still = 'h-10 w-[71px] rounded-[4px]';
  const sleeve = 'size-10 rounded-[4px]';
  switch (find.kind) {
    case 'film':
    case 'episode':
    case 'lesson': {
      const { path, modified, duration } = find.video;
      const at = entry && entry.position > 0 ? entry.position : stillAt(duration);
      return <Still path={path} version={modified} at={at} className={still} />;
    }
    case 'series':
    case 'course': {
      const { path, modified, duration } = find.shelf.videos[0]!;
      return <Still path={path} version={modified} at={stillAt(duration)} className={still} />;
    }
    case 'song':
      return <Artwork path={find.song.path} version={find.song.modified} width={128} className={sleeve} />;
    case 'album':
      return <Artwork path={find.album.cover} width={128} className={sleeve} />;
    case 'artist':
      return <Artwork path={find.artist.albums[0]!.cover} width={128} className={sleeve} />;
    default:
      return (
        <span className="grid h-6 w-[26px] shrink-0 place-items-center text-fg-muted">
          <Icon name={find.kind === 'command' ? find.icon : find.kind} size={18} />
        </span>
      );
  }
}

/** What a thing is called, and what it is. */
function useWords(find: Find, entry: Entry | undefined): { title: string; under: string } {
  const rate = useSpeedIn(find.kind === 'lesson' && find.shelf ? find.shelf.id : null);
  const said = (...parts: string[]) => parts.filter(Boolean).join(', ');
  switch (find.kind) {
    case 'film':
      return {
        title: titleOf(find.video.file),
        under: said('Film', timeLeft(find.video.duration, entry?.position ?? 0, rate)),
      };
    case 'episode':
      return {
        title: titleOf(find.video.file),
        under: said(apart(find.shelf!.show), episodeName(find.video.file).toLowerCase()),
      };
    case 'lesson':
      return { title: lessonTitle(find.video.file), under: `${apart(find.shelf!.name)}, lesson ${find.number}` };
    case 'series':
      return { title: find.shelf.name, under: said('Series', count(find.shelf.videos.length, 'episode')) };
    case 'course':
      return { title: find.shelf.name, under: said('Course', count(find.shelf.videos.length, 'lesson')) };
    case 'song':
      return { title: find.song.title, under: find.song.artist ?? '' };
    case 'album':
      return { title: find.album.title, under: said('Album', apart(find.album.artist)) };
    case 'artist':
      return { title: find.artist.name, under: said('Artist', count(find.artist.albums.length, 'album')) };
    case 'playlist':
      return { title: find.list.name, under: count(find.list.paths.length, 'song') };
    case 'link':
      return { title: 'Play this link', under: find.link };
    case 'command':
      return { title: find.label, under: '' };
  }
}
