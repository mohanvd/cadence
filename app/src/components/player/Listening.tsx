import * as React from 'react';
import { Track } from '@/components/frame/Position';
import { Queue } from '@/components/frame/Queue';
import { VolumeBars } from '@/components/frame/VolumeBars';
import { WindowButtons } from '@/components/frame/WindowButtons';
import { Artwork } from '@/components/library/Artwork';
import { ShuffleToggle } from '@/components/library/PlayAll';
import { HiddenRange } from '@/components/ui/hidden-range';
import { Hit } from '@/components/ui/hit';
import { toggleMini } from '@/features/mini';
import { useMedia, useRoomForQueue } from '@/features/useMedia';
import { useLevels } from '@/features/useLevels';
import { useScrub } from '@/features/useScrub';
import { formatTime } from '@/lib/format';
import { nameOf, pathKey, stemOf } from '@/lib/identity';
import type { Song } from '@/lib/library';
import { activeMenu } from '@/lib/menus';
import { upcoming } from '@/lib/queue';
import { cn } from '@/lib/utils';
import { useLibraryStore } from '@/store/libraryStore';
import { useIsPaused } from '@/store/playerStore';
import { useQueueControls, useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { PlayPause, useHint } from './Buttons';

/** In full screen everything but the record goes after this long without a hand on it. */
const IDLE_MS = 3000;

const REPEAT = { off: 'Repeat', all: 'Repeating all', one: 'Repeating this song' } as const;

/**
 * What is playing, as large as the window, or the screen.
 *
 * The transport's other size. The sleeve is in the middle and its colour is the
 * room; the song is at its foot on one side and what comes next on the other;
 * and the song's own shape is the timeline, from edge to edge. Nothing here
 * reads the sound: see `MusicStage` for why there is no spectrum.
 */
export function Listening({
  path,
  title,
  song,
  fullscreen,
  onFullscreen,
  onClose,
  extra,
}: {
  path: string | null;
  /** The file's name, for when it does not say what it is. */
  title: string;
  song: Song | null;
  fullscreen: boolean;
  onFullscreen: () => void;
  onClose: () => void;
  /** The player's menu, which works on things that exist only there. */
  extra?: React.ReactNode;
}) {
  const queue = useQueueControls();
  const label = useSession((state) => state.label);
  const room = useRoomForQueue();
  /* Its own, and shut to begin with. The library has the queue beside it
     because there is a page to go back to; here it would be half the room. */
  const [queueOpen, setQueueOpen] = React.useState(false);
  const paused = useIsPaused();
  const idle = useIdle(fullscreen);
  const hint = useHint();
  const fades = cn('transition-opacity duration-[360ms]', idle && 'pointer-events-none opacity-0');

  return (
    <section
      aria-label="Now playing"
      className={cn(
        'fixed inset-0 z-20 flex overflow-hidden bg-live-ground select-none animate-in fade-in-0 slide-in-from-bottom-4 duration-[360ms] ease-[var(--ease-out-quint)]',
        idle && 'cursor-none',
      )}
    >
      {/* The sleeve again, blurred past recognition, for its colour. It moves
          only on the full screen, and only with the music. */}
      <span className="pointer-events-none absolute inset-0" aria-hidden>
        {path && (
          <Artwork
            key={path}
            path={path}
            width={128}
            className={cn(
              'absolute -inset-[20%] bg-transparent opacity-60 blur-[90px] saturate-150 [&>svg]:hidden',
              fullscreen && 'animate-[room-drift_48s_ease-in-out_infinite_alternate]',
              paused && '[animation-play-state:paused]',
            )}
          />
        )}
        <span className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/30 to-black/80" />
      </span>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <header
          data-tauri-drag-region
          className={cn('flex h-[var(--cd-titlebar)] shrink-0 items-center gap-2 pl-5 max-[899px]:pl-2', fades)}
        >
          <Hit label="Back to the library" shortcut="Esc" icon="down" size={20} onClick={onClose} />
          <bdi className="pointer-events-none min-w-0 flex-1 truncate text-fg-soft">
            {label && `Playing from ${label}`}
          </bdi>
          {!fullscreen && !(room && queueOpen) && <WindowButtons />}
        </header>

        {/* A container, so the sleeve is measured against the room there is. */}
        <div
          className="mx-[clamp(20px,4vw,72px)] min-h-0 flex-1 [container-type:size]"
          onDoubleClick={(event) => {
            if (!(event.target as Element).closest('button')) onFullscreen();
          }}
        >
          <div className="grid size-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] content-center items-end gap-x-[clamp(20px,3cqw,56px)] portrait:grid-cols-1 portrait:justify-items-center portrait:gap-y-6">
            <Words song={song} title={title} path={path} />
            <Artwork
              key={path}
              path={path}
              {...(song && { version: song.modified })}
              width={1400}
              className="aspect-square w-[min(94cqh,46cqw,860px)] rounded-[8px] shadow-[var(--cd-lift-4)] animate-in fade-in-0 zoom-in-[.97] duration-[360ms] portrait:-order-1 portrait:w-[min(66cqh,92cqw)]"
            />
            {!queueOpen && <Next className="justify-self-end portrait:hidden" />}
          </div>
        </div>

        <footer className="shrink-0 px-[clamp(20px,4vw,72px)] pt-[clamp(8px,2.4vh,28px)] pb-[clamp(10px,2.6vh,30px)]">
          <Shape path={path} />
          <div className={cn('mt-[clamp(0px,1.2vh,12px)] grid grid-cols-[1fr_auto_1fr] items-center', fades)}>
            <span />
            <div className="flex items-center gap-3">
              <ShuffleToggle size={20} className="size-10" />
              <Hit label="Previous" icon="previous" size={22} className="size-11" onClick={queue.previous} {...hint('previous')} />
              <PlayPause size={24} className="size-14 rounded-full bg-accent text-accent-fg hover:bg-accent-hover" />
              <Hit
                label="Next"
                icon="next"
                size={22}
                className="size-11"
                onClick={queue.next}
                disabled={!queue.hasNext}
                {...hint('next')}
              />
              <Hit
                label={REPEAT[queue.repeat]}
                icon={queue.repeat === 'one' ? 'repeatOne' : 'repeat'}
                size={20}
                pressed={queue.repeat !== 'off'}
                dot
                onClick={queue.cycleRepeat}
                className="size-10"
              />
            </div>
            <div className="flex items-center justify-end gap-1">
              <Hit
                label={queueOpen ? 'Hide the queue' : 'Show the queue'}
                icon="queue"
                pressed={queueOpen}
                dot
                onClick={() => setQueueOpen(!queueOpen)}
              />
              {extra}
              <Hit
                label="Mini player"
                icon="miniPlayer"
                shortcut="Ctrl M"
                onClick={() => void toggleMini()}
                className="max-[1023px]:hidden"
              />
              <Hit
                label={fullscreen ? 'Leave full screen' : 'Full screen'}
                icon={fullscreen ? 'exitFullscreen' : 'fullscreen'}
                onClick={onFullscreen}
                {...hint('fullscreen')}
              />
              <VolumeBars className="ml-2 max-[759px]:hidden" />
            </div>
          </div>
        </footer>
      </div>

      {queueOpen && !idle && (
        <Queue
          docked={room}
          buttons={!fullscreen}
          onClose={() => setQueueOpen(false)}
          {...(room && { className: 'relative bg-black/30' })}
        />
      )}
    </section>
  );
}

/** What it is, who it is by and what it is from, with the way to each. */
function Words({ song, title, path }: { song: Song | null; title: string; path: string | null }) {
  const albums = useLibraryStore((state) => state.albums);
  const album = React.useMemo(
    () => (path ? albums.find((entry) => entry.songs.some((each) => each.path === path)) : undefined),
    [albums, path],
  );
  const { visit } = useViewStore.getState();
  const year = song?.year ?? album?.year;
  const name = song?.title ?? stemOf(title);
  return (
    <div key={path} className="relative z-10 w-full min-w-0 animate-in fade-in-0 duration-[360ms] portrait:text-center">
      <h1
        className={cn(
          'line-clamp-4 font-display leading-[1.15] font-semibold tracking-[-0.01em] text-balance text-fg',
          name.length > 24 ? 'text-[clamp(18px,2.5cqw,44px)]' : 'text-[clamp(20px,3.3cqw,60px)]',
        )}
      >
        <bdi>{name}</bdi>
      </h1>
      {song?.artist && (
        <p className="mt-[0.5em] truncate text-[clamp(14px,1.5cqw,24px)] text-fg">
          <Way go={album && (() => visit('artists', album.artist))}>{song.artist}</Way>
        </p>
      )}
      {(song?.album || year) && (
        <p className="mt-0.5 truncate text-[clamp(12px,1.1cqw,18px)] text-fg-soft">
          {song?.album && <Way go={album && (() => visit('albums', album.id))}>{song.album}</Way>}
          {song?.album && year ? `, ${year}` : year}
        </p>
      )}
    </div>
  );
}

/** What plays after this, which is also a button that plays it. */
function Next({ className }: { className?: string }) {
  const at = useSession((state) => upcoming(state.queue)[0]);
  const path = useSession((state) => (at === undefined ? null : (state.queue.items[at] ?? null)));
  const song = useLibraryStore((state) => (path ? state.songAt.get(pathKey(path)) : undefined));
  if (at === undefined || path === null) return null;
  const name = song?.title ?? stemOf(nameOf(path));
  return (
    <button
      type="button"
      aria-label={`Play ${name}, which is next`}
      onClick={() => useSession.getState().jump(at)}
      className={cn(
        '-mr-2 -mb-2 flex max-w-full min-w-0 items-center gap-3 rounded-[8px] p-2 text-left transition-colors duration-[120ms] hover:bg-white/10',
        className,
      )}
    >
      <Artwork path={path} version={song?.modified} width={128} className="size-[clamp(40px,4.4cqw,64px)] rounded-[4px]" />
      <span className="min-w-0 max-[899px]:hidden">
        <span className="block text-[12px] text-fg-soft">Next</span>
        <bdi className="block truncate text-[clamp(13px,1.1cqw,18px)] font-semibold text-fg">{name}</bdi>
        {song?.artist && <bdi className="block truncate text-[clamp(12px,0.95cqw,16px)] text-fg-soft">{song.artist}</bdi>}
      </span>
    </button>
  );
}

/** A name, and a button where the library has somewhere for it to go. */
const Way = ({ go, children }: { go: (() => void) | undefined; children: string }) =>
  go ? (
    <button type="button" onClick={go} className="rounded-[4px] hover:text-fg hover:underline">
      <bdi>{children}</bdi>
    </button>
  ) : (
    <bdi>{children}</bdi>
  );

/** The song's own shape from one side to the other, and the way to anywhere in it. */
function Shape({ path }: { path: string | null }) {
  const { at, duration, known, done, range } = useScrub();
  const levels = useLevels(path);
  const low = useMedia('(max-height: 560px)');
  return (
    <div>
      <span className="relative flex h-16 items-center [@media(max-height:560px)]:h-10">
        <Track levels={levels} done={done} most={400} height={low ? 36 : 60} />
        <HiddenRange {...range} />
      </span>
      <div className="mt-1 flex justify-between text-[12px] text-fg-muted tabular-nums">
        <span>{formatTime(at, duration)}</span>
        <span>{known ? formatTime(duration, duration) : ''}</span>
      </div>
    </div>
  );
}

/** Whether the pointer and the keyboard have been still for a while, and it is playing. */
function useIdle(watching: boolean): boolean {
  const paused = useIsPaused();
  const enabled = watching && !paused;
  const [idle, setIdle] = React.useState(false);
  React.useEffect(() => {
    if (!enabled) return undefined;
    let timer = 0;
    const rest = () => {
      // Somebody reading a menu is not idle.
      if (activeMenu() === null) setIdle(true);
      else wake();
    };
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(rest, IDLE_MS);
    };
    wake();
    const signs = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;
    for (const sign of signs) window.addEventListener(sign, wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const sign of signs) window.removeEventListener(sign, wake);
      setIdle(false);
    };
  }, [enabled]);
  return idle;
}
