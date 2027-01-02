import type * as React from 'react';
import { Artwork } from '@/components/library/Artwork';
import { ShuffleToggle } from '@/components/library/PlayAll';
import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import { Tooltip } from '@/components/ui/tooltip';
import { toggleQueue, useRoomForQueue } from '@/features/useMedia';
import { toggleMini } from '@/features/mini';
import type { Song } from '@/lib/library';
import { stemOf } from '@/lib/identity';
import { useIsPaused, usePlayerActions } from '@/store/playerStore';
import { useQueueControls } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { Position } from './Position';
import { VolumeBars } from './VolumeBars';

const REPEAT = { off: 'Repeat', all: 'Repeating all', one: 'Repeating this song' } as const;

/**
 * What is playing, along the bottom of the window.
 *
 * Drawn from inside the player, because the menu passed as `extra` works on the
 * equaliser, the sleep timer and the loop, which exist only there.
 */
export function Transport({
  path,
  title,
  song,
  extra,
}: {
  path: string | null;
  /** The file's name, for when it does not say what it is. */
  title: string;
  song: Song | null;
  extra?: React.ReactNode;
}) {
  const paused = useIsPaused();
  const { togglePlay } = usePlayerActions();
  const queue = useQueueControls();
  const room = useRoomForQueue();
  const queueOpen = useViewStore((state) => (room ? state.queueOpen : state.queueOver));

  return (
    <footer
      aria-label="Now playing"
      className="relative z-10 flex h-[var(--cd-transport-height)] shrink-0 items-center gap-6 bg-transport pr-5 pl-3.5 select-none max-[899px]:gap-3 max-[899px]:pr-3"
    >
      <Playing path={path} name={song?.title ?? stemOf(title)} by={song?.artist ?? ''} />

      <div className="flex min-w-0 flex-1 items-center gap-1.5 max-[899px]:gap-0.5">
        <Hit label="Previous" icon="previous" onClick={queue.previous} />
        <Tooltip label={paused ? 'Play' : 'Pause'} shortcut="Space">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={paused ? 'Play' : 'Pause'}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-fg transition-colors duration-[120ms] hover:bg-accent-hover"
          >
            <Icon name={paused ? 'play' : 'pause'} size={18} />
          </button>
        </Tooltip>
        <Hit label="Next" icon="next" onClick={queue.next} disabled={!queue.hasNext} />
        <Position path={path} />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <ShuffleToggle className="max-[759px]:hidden" />
        <Hit
          label={REPEAT[queue.repeat]}
          icon={queue.repeat === 'one' ? 'repeatOne' : 'repeat'}
          pressed={queue.repeat !== 'off'}
          dot
          onClick={queue.cycleRepeat}
          className="max-[759px]:hidden"
        />
        <Hit
          label={queueOpen ? 'Hide the queue' : 'Show the queue'}
          icon="queue"
          pressed={queueOpen}
          dot
          onClick={toggleQueue}
        />
        {extra}
        <Hit label="Mini player" icon="miniPlayer" shortcut="Ctrl M" onClick={() => void toggleMini()} className="max-[899px]:hidden" />
        <VolumeBars className="ml-2" />
      </div>
    </footer>
  );
}

/** The song. Pressed, it fills the window. */
function Playing({ path, name, by }: { path: string | null; name: string; by: string }) {
  return (
    <button
      type="button"
      aria-label={`Now playing: ${[name, by].filter(Boolean).join(', ')}`}
      onClick={() => useViewStore.getState().setPlayer(true)}
      className="group -ml-1.5 flex w-[256px] min-w-0 shrink items-center gap-3 rounded-[6px] p-1.5 text-left transition-colors duration-[120ms] hover:bg-hover max-[899px]:w-[186px] max-[759px]:w-[138px]"
    >
      <Artwork path={path} width={128} className="size-[50px] rounded-[4px]" />
      <span className="min-w-0 flex-1">
        <bdi className="block truncate font-semibold text-fg">{name}</bdi>
        {by && <bdi className="block truncate text-fg-muted">{by}</bdi>}
      </span>
      <Icon
        name="up"
        size={18}
        className="mr-1 shrink-0 text-fg-subtle transition-colors duration-[120ms] group-hover:text-fg max-[759px]:hidden"
      />
    </button>
  );
}
