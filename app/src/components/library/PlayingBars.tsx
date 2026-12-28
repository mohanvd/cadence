import { cn } from '@/lib/utils';
import { useIsPaused } from '@/store/playerStore';

/** Three bars beside what is playing. They move while it does, and are still when it is not. */
export function PlayingBars({ className }: { className?: string }) {
  const paused = useIsPaused();
  return (
    <span
      role="img"
      aria-label={paused ? 'Paused' : 'Playing'}
      className={cn('playing-bars inline-flex h-3.5 items-end gap-0.5 text-live', className)}
      data-still={paused || undefined}
    >
      {[14, 8, 11].map((height) => (
        <span key={height} className="w-[3px] rounded-full bg-current" style={{ height }} />
      ))}
    </span>
  );
}
