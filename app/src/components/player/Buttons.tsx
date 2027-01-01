import * as React from 'react';
import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import { Tooltip } from '@/components/ui/tooltip';
import { BINDINGS, hintOf } from '@/features/keyboard/useKeyboardShortcuts';
import { cn } from '@/lib/utils';
import { useIsPaused, usePlayerActions } from '@/store/playerStore';
import { useQueueControls } from '@/store/sessionStore';
import { useSettings } from '@/store/settingsStore';

/** For a button drawn on a picture, whatever the theme. */
export const ON_PICTURE = 'text-white hover:bg-white/10 hover:text-white';

/** The key that does the same, as set in Settings. */
export function useHint(): (id: string) => { shortcut?: string } {
  const keys = useSettings((state) => state.keys);
  return (id) => {
    const binding = BINDINGS.find((candidate) => candidate.id === id);
    const shortcut = binding && hintOf(binding, keys);
    return shortcut ? { shortcut } : {};
  };
}

export function PlayPause({ size, className }: { size: number; className: string }) {
  const paused = useIsPaused();
  const { togglePlay } = usePlayerActions();
  const label = paused ? 'Play' : 'Pause';
  return (
    <Tooltip label={label} {...useHint()('play')}>
      <button
        type="button"
        aria-label={label}
        onClick={togglePlay}
        className={cn('grid shrink-0 place-items-center transition-colors duration-[120ms]', className)}
      >
        <Icon name={paused ? 'play' : 'pause'} size={size} />
      </button>
    </Tooltip>
  );
}

/** Back and forward a little, by as much as Settings says. */
export function Skips({ className }: { className?: string }) {
  const { seekBy } = usePlayerActions();
  const seconds = useSettings((state) => state.seekShort);
  const hint = useHint();
  return (
    <>
      <Hit
        label={`Back ${seconds} seconds`}
        icon="rewind"
        onClick={() => seekBy(-seconds)}
        className={className}
        {...hint('back-short')}
      />
      <Hit
        label={`Forward ${seconds} seconds`}
        icon="forward"
        onClick={() => seekBy(seconds)}
        className={className}
        {...hint('forward-short')}
      />
    </>
  );
}

/** To the file before and the one after, where there is one. */
export function Neighbours({ className }: { className?: string }) {
  const { hasPrevious, hasNext, previous, next } = useQueueControls();
  if (!hasPrevious && !hasNext) return null;
  return (
    <>
      <Hit label="Previous" icon="previous" disabled={!hasPrevious} onClick={previous} className={className} />
      <Hit label="Next" icon="next" disabled={!hasNext} onClick={next} className={className} />
    </>
  );
}

/**
 * Publish how tall the controls are, for what has to keep clear of them.
 *
 * Measured, because the height follows the size the viewer chose for them.
 */
export function useControlHeight(ref: React.RefObject<HTMLElement | null>): void {
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const publish = () =>
      document.documentElement.style.setProperty(
        '--control-height',
        `${Math.round(element.getBoundingClientRect().height)}px`,
      );
    publish();
    const resized = new ResizeObserver(publish);
    resized.observe(element);
    return () => resized.disconnect();
  }, [ref]);
}
