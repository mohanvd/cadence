import * as React from 'react';
import { barsOf } from '@/lib/levels';
import { cn } from '@/lib/utils';

/** The shortest bar, for silence. Lower than this it stops being a bar. */
const LEAST = 4;

/** How loud a recording is, as upright bars, coloured up to where it has got. */
export const Waveform = React.memo(function Waveform({
  levels,
  count,
  done,
  height = 34,
  played = 'bg-live',
  spread = false,
}: {
  levels: readonly number[];
  count: number;
  /** From 0 to 1. */
  done: number;
  height?: number;
  played?: string;
  /** Bars as wide as they fit, 2 pixels apart, and not 3 pixels each. */
  spread?: boolean;
}) {
  const bars = React.useMemo(() => barsOf(levels, count), [levels, count]);
  return (
    <span aria-hidden className={cn('flex w-full items-center', spread ? 'gap-0.5' : 'justify-between')}>
      {bars.map((level, at) => (
        <span
          key={at}
          className={cn(
            spread ? 'min-w-0 flex-1' : 'w-[3px] shrink-0',
            'rounded-[2px] transition-colors duration-[360ms]',
            at < done * bars.length ? played : 'bg-[var(--cd-text-disabled)]',
          )}
          style={{ height: LEAST + level * (height - LEAST) }}
        />
      ))}
    </span>
  );
});
