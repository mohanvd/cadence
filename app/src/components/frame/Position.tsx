import { Waveform } from '@/components/ui/waveform';
import { useWidth } from '@/components/ui/scroller';
import { HiddenRange } from '@/components/ui/hidden-range';
import { useLevels } from '@/features/useLevels';
import { useScrub } from '@/features/useScrub';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/** A bar this wide and the gap after it. Fewer are drawn where fewer fit. */
const PITCH = 6;
const BARS = 96;

/** The song's own shape once it has been measured, and a plain line until then. */
export function Track({
  levels,
  done,
  most = BARS,
  height,
}: {
  levels: readonly number[];
  done: number;
  /** The most bars to draw, where there is room for them. */
  most?: number;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLSpanElement>();
  return (
    <span ref={ref} className="flex h-full w-full items-center">
      {levels.length > 0 ? (
        <Waveform levels={levels} count={Math.min(most, Math.floor(width / PITCH))} done={done} {...(height && { height })} />
      ) : (
        <span className="h-1 w-full overflow-hidden rounded-[2px] bg-[var(--cd-text-disabled)]">
          <span className="block h-full rounded-[2px] bg-live" style={{ width: `${done * 100}%` }} />
        </span>
      )}
    </span>
  );
}

/** Where the song is, and the way to anywhere else in it. */
export function Position({ path, className }: { path: string | null; className?: string }) {
  const { at, duration, known, done, range } = useScrub();
  const levels = useLevels(path);
  return (
    <>
      <span className="ml-2.5 w-9 shrink-0 text-right text-[12px] text-fg-muted tabular-nums">
        {formatTime(at, duration)}
      </span>
      <span className={cn('relative mx-2 flex h-10 min-w-0 flex-1 items-center', className)}>
        <Track levels={levels} done={done} />
        <HiddenRange {...range} />
      </span>
      <span className="w-9 shrink-0 text-[12px] text-fg-muted tabular-nums">
        {known ? formatTime(duration, duration) : ''}
      </span>
    </>
  );
}
