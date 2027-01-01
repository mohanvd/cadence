import { HiddenRange } from '@/components/ui/hidden-range';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { usePlayerStore } from '@/store/playerStore';

const BARS = [5, 8, 11, 14, 17, 20, 23];
const STEP = 0.05;

/** Seven bars. Click, drag, the wheel and the arrow keys all set them. */
export function VolumeBars({
  className,
  overPicture = false,
}: {
  className?: string;
  /** On a film, where the theme's own greys could be lost. */
  overPicture?: boolean;
}) {
  const { volume, muted, setVolume } = usePlayerStore();
  const shown = muted ? 0 : volume;
  const percent = Math.round(shown * 100);
  // Any sound at all lights the first bar. Only silence is dark.
  const lit = Math.ceil(shown * BARS.length - 0.001);
  const nudge = (by: number) => setVolume(Math.min(Math.max(shown + by, 0), 1));

  return (
    <Tooltip label={muted ? 'Muted' : `Volume ${percent}%`}>
      <span
        // The player also turns the wheel into volume, and leaves this one alone.
        data-scrollable
        className={cn('relative flex h-9 shrink-0 items-center gap-[3px]', className)}
        onWheel={(event) => nudge(event.deltaY < 0 ? STEP : -STEP)}
      >
        {BARS.map((height, at) => (
          <span
            key={height}
            aria-hidden
            className={cn(
              'w-[3px] rounded-[2px] transition-colors duration-[120ms]',
              at < lit
                ? overPicture ? 'bg-white' : 'bg-fg'
                : overPicture ? 'bg-white/35' : 'bg-[var(--cd-text-disabled)]',
            )}
            style={{ height }}
          />
        ))}
        <HiddenRange
          aria-label="Volume"
          aria-valuetext={muted ? 'Muted' : `${percent}%`}
          min={0}
          max={1}
          step={0.01}
          value={shown}
          onChange={(event) => setVolume(Number(event.target.value))}
          onKeyDown={(event) => {
            const up = event.key === 'ArrowUp' || event.key === 'ArrowRight';
            if (!up && event.key !== 'ArrowDown' && event.key !== 'ArrowLeft') return;
            event.preventDefault();
            nudge(up ? STEP : -STEP);
          }}
        />
      </span>
    </Tooltip>
  );
}
