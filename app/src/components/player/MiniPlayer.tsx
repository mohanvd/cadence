import * as React from 'react';
import { Track } from '@/components/frame/Position';
import { Artwork } from '@/components/library/Artwork';
import { HiddenRange } from '@/components/ui/hidden-range';
import { Hit } from '@/components/ui/hit';
import { leaveMini, SHAPES, useWindowDrag } from '@/features/mini';
import { useLevels } from '@/features/useLevels';
import { useScrub } from '@/features/useScrub';
import { formatTime } from '@/lib/format';
import { stemOf } from '@/lib/identity';
import type { Song } from '@/lib/library';
import { cn } from '@/lib/utils';
import { useQueueControls } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { ON_PICTURE, PlayPause, useControlHeight } from './Buttons';

const BACK = { label: 'Back to the full window', shortcut: 'Ctrl M' };

/** A film in the mini player: pause, where it is, and the way back. */
export function MiniFilm({ shown }: { shown: boolean }) {
  const ref = React.useRef<HTMLElement>(null);
  useControlHeight(ref);
  const { at, duration, done, range } = useScrub();
  return (
    <footer
      ref={ref}
      data-player-chrome
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 flex items-center gap-1 bg-gradient-to-t from-black/80 to-transparent px-3 pt-12 pb-2.5 text-white',
        'transition-opacity duration-200 ease-[var(--ease-out-quint)] focus-within:opacity-100',
        !shown && 'opacity-0',
      )}
    >
      <PlayPause size={20} className={cn('size-10 rounded-[6px]', ON_PICTURE)} />
      <span className="shrink-0 tabular-nums">{formatTime(at, duration)}</span>
      <span className="relative mx-4 flex h-10 min-w-0 flex-1 items-center">
        <span className="h-1 w-full overflow-hidden rounded-[2px] bg-white/40">
          <span className="block h-full rounded-[2px] bg-white" style={{ width: `${done * 100}%` }} />
        </span>
        <HiddenRange {...range} />
      </span>
      <Hit {...BACK} icon="fullscreen" onClick={leaveMini} className={cn('size-10', ON_PICTURE)} />
    </footer>
  );
}

function Bars({ path, count, className }: { path: string | null; count: number; className: string }) {
  const { done, range } = useScrub();
  const levels = useLevels(path);
  return (
    <span className={cn('relative flex h-8 items-center', className)}>
      <Track levels={levels} done={done} most={count} height={28} />
      <HiddenRange {...range} />
    </span>
  );
}

function Controls({ className, disc, step }: { className?: string; disc: string; step?: string }) {
  const { hasNext, previous, next } = useQueueControls();
  return (
    <span className={cn('flex shrink-0 items-center gap-1', className)}>
      <Hit label="Previous" icon="previous" size={16} onClick={previous} className={step} />
      <PlayPause size={16} className={cn('size-9 rounded-full', disc)} />
      <Hit label="Next" icon="next" size={16} disabled={!hasNext} onClick={next} className={step} />
    </span>
  );
}

/** What is over the sleeve while the pointer or the keyboard is on it. */
const OVER_SLEEVE =
  'absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100 focus-within:opacity-100';

/** Music in the mini player: a bar, or the sleeve with the song under it. */
export function MiniMusic({ path, title, song }: { path: string | null; title: string; song: Song | null }) {
  const tall = useViewStore((state) => state.miniTall);
  const { setMiniTall } = useViewStore.getState();
  const drag = useWindowDrag();
  const name = song?.title ?? stemOf(title);
  const by = song?.artist ?? '';

  const words = (
    <span className="min-w-0 flex-1">
      <bdi className="block truncate text-[14px] font-semibold text-fg">{name}</bdi>
      {by && <bdi className="block truncate text-fg-muted">{by}</bdi>}
    </span>
  );
  const ways = (
    <>
      <Hit
        label={tall ? 'Show as a bar' : 'Show the whole sleeve'}
        icon={tall ? 'queue' : 'album'}
        onClick={() => setMiniTall(!tall)}
        className={ON_PICTURE}
      />
      <Hit {...BACK} icon="fullscreen" onClick={leaveMini} className={ON_PICTURE} />
    </>
  );

  return (
    <section
      aria-label="Mini player"
      {...drag}
      onDoubleClick={(event) => {
        if (!(event.target as Element).closest('button, input')) leaveMini();
      }}
      className={cn(
        'group fixed inset-0 z-[150] overflow-hidden select-none',
        tall ? 'bg-live-ground' : 'flex items-center gap-4 bg-surface-1 py-3 pr-4 pl-3',
      )}
    >
      {tall ? (
        <>
          <span className="relative block" style={{ height: SHAPES.tall.width }}>
            <Artwork path={path} width={560} className="size-full" />
            <span className={OVER_SLEEVE}>
              <Controls disc="bg-white text-black hover:bg-white/90" step={ON_PICTURE} />
              <span className="absolute top-2 right-2 flex">{ways}</span>
            </span>
          </span>
          <div className="px-4 pt-3.5">
            {words}
            <Bars path={path} count={42} className="mt-2.5" />
          </div>
        </>
      ) : (
        <>
          <span className="relative size-[88px] shrink-0 overflow-hidden rounded-[6px]">
            <Artwork path={path} width={256} className="size-full" />
            <span className={OVER_SLEEVE}>{ways}</span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              {words}
              <Controls disc="bg-accent text-accent-fg hover:bg-accent-hover" />
            </div>
            <Bars path={path} count={52} className="mt-2" />
          </div>
        </>
      )}
    </section>
  );
}
