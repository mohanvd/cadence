import * as React from 'react';
import { Tooltip } from '@/components/ui/tooltip';
import { formatSpeed, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useCurrentTime, useDuration, usePlaybackRate } from '@/store/playerStore';

/* Written as a bare word by every version so far, and not as JSON. */
const MODE = 'cadence-time-display';

function savedMode(): boolean {
  try {
    return localStorage.getItem(MODE) === 'remaining';
  } catch {
    return false;
  }
}

/**
 * How far in, and out of how much. Press it for how long is left instead, which
 * is counted at the speed it is playing.
 */
export function TimeReadout({ className, faint }: { className?: string; faint: string }) {
  const now = useCurrentTime();
  const duration = useDuration();
  const rate = usePlaybackRate();
  const [remaining, setRemaining] = React.useState(savedMode);

  const toggle = () => {
    setRemaining(!remaining);
    try {
      localStorage.setItem(MODE, remaining ? 'elapsed' : 'remaining');
    } catch {
      // Kept for this window only.
    }
  };

  const label = remaining ? 'Show how far in' : 'Show how long is left';
  return (
    <Tooltip label={label}>
      <button
        type="button"
        onClick={toggle}
        className={cn('shrink-0 rounded-[4px] whitespace-nowrap tabular-nums select-none', className)}
      >
        {remaining ? `−${formatTime((duration - now) / rate, duration)}` : formatTime(now, duration)}{' '}
        <span className={faint}>
          {!remaining && `/ ${formatTime(duration, duration)}`}
          {remaining && rate !== 1 && `at ${formatSpeed(rate)}`}
        </span>
      </button>
    </Tooltip>
  );
}
