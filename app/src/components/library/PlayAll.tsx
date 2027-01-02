import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import { Tooltip } from '@/components/ui/tooltip';
import type { Song } from '@/lib/library';
import { cn } from '@/lib/utils';
import { useIsListPlaying, useSession } from '@/store/sessionStore';

/** Whether the order is mixed. A way of playing and not a thing to play: it starts nothing. */
export function ShuffleToggle({ size = 18, className }: { size?: number; className?: string }) {
  const on = useSession((state) => state.queue.shuffle);
  return (
    <Hit
      label={on ? 'Turn shuffle off' : 'Turn shuffle on'}
      icon="shuffle"
      size={size}
      pressed={on}
      dot
      onClick={useSession.getState().toggleShuffle}
      className={className}
    />
  );
}

/**
 * Play a whole list, or pause it while it is the one playing.
 *
 * `list` names it, so the button knows its own list from another with the same
 * title.
 */
export function PlayAll({
  songs,
  label,
  list,
  large = false,
}: {
  songs: readonly Song[];
  label: string;
  list: string;
  large?: boolean;
}) {
  const playing = useIsListPlaying(list);
  const word = playing ? 'Pause' : 'Play';
  const button = (
    <Tooltip key="play" label={word}>
      <button
        type="button"
        aria-label={`${word} ${label}`}
        disabled={songs.length === 0}
        onClick={() => useSession.getState().playAll(songs.map((song) => song.path), label, list)}
        className={cn(
          'grid shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition-colors duration-[120ms]',
          'hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-40',
          large ? 'size-14' : 'size-11',
        )}
      >
        <Icon name={playing ? 'pause' : 'play'} size={large ? 24 : 20} />
      </button>
    </Tooltip>
  );
  return (
    <div className={cn('flex items-center', large ? 'gap-3' : 'flex-row-reverse gap-2')}>
      {button}
      <ShuffleToggle size={large ? 24 : 20} className={large ? 'size-12' : 'size-10'} />
    </div>
  );
}
