import * as React from 'react';
import { HiddenRange } from '@/components/ui/hidden-range';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useCurrentTime, useDuration, usePlayerActions, usePlayerStore } from '@/store/playerStore';
import { settings } from '@/store/settingsStore';

/** Where the song is, and the way to anywhere else in it. */
export function Position({ className }: { className?: string }) {
  const now = useCurrentTime();
  const duration = useDuration();
  const { seek, seekBy, pause, play } = usePlayerActions();
  const [held, setHeld] = React.useState<number | null>(null);
  const resume = React.useRef(false);

  const known = duration > 0 && Number.isFinite(duration);
  const at = held ?? now;
  const release = () => {
    if (held === null) return;
    setHeld(null);
    if (resume.current) play();
    resume.current = false;
  };

  return (
    <>
      <span className="ml-2.5 w-9 shrink-0 text-right text-[12px] text-fg-muted tabular-nums">
        {formatTime(at, duration)}
      </span>
      <span className={cn('relative mx-2 flex h-10 min-w-0 flex-1 items-center', className)}>
        <span className="h-1 w-full overflow-hidden rounded-[2px] bg-[var(--cd-text-disabled)]">
          <span
            className="block h-full rounded-[2px] bg-live"
            style={{ width: known ? `${Math.min(at / duration, 1) * 100}%` : 0 }}
          />
        </span>
        <HiddenRange
          aria-label="Position"
          aria-valuetext={`${formatTime(at, duration)} of ${formatTime(duration, duration)}`}
          min={0}
          max={known ? duration : 1}
          step="any"
          value={known ? Math.min(at, duration) : 0}
          disabled={!known}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            // Quiet through the drag, or it plays a scrap of every place passed.
            resume.current = !usePlayerStore.getState().paused;
            if (resume.current) pause();
            setHeld(now);
          }}
          onChange={(event) => {
            const to = Number(event.target.value);
            if (held !== null) setHeld(to);
            seek(to);
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
          onBlur={release}
          onKeyDown={(event) => {
            const { seekShort, seekLong } = settings();
            const by = event.shiftKey ? seekLong : seekShort;
            if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') seekBy(-by);
            else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') seekBy(by);
            else return;
            event.preventDefault();
          }}
        />
      </span>
      <span className="w-9 shrink-0 text-[12px] text-fg-muted tabular-nums">
        {known ? formatTime(duration, duration) : ''}
      </span>
    </>
  );
}
