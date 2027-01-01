import * as React from 'react';
import { formatTime } from '@/lib/format';
import { useCurrentTime, useDuration, usePlayerActions, usePlayerStore } from '@/store/playerStore';
import { settings } from '@/store/settingsStore';

/**
 * Where playback is, and how a slider moves it.
 *
 * Every position in the app is a `HiddenRange` with something drawn under it.
 * This is what they share. What is drawn follows the pointer during a drag and
 * not the clock, or the two would fight over it.
 */
export function useScrub() {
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

  const range = {
    'aria-label': 'Position',
    'aria-valuetext': `${formatTime(at, duration)} of ${formatTime(duration, duration)}`,
    min: 0,
    max: known ? duration : 1,
    step: 'any',
    value: known ? Math.min(at, duration) : 0,
    disabled: !known,
    onPointerDown: (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      // Quiet through the drag, or it plays a scrap of every place passed.
      resume.current = !usePlayerStore.getState().paused;
      if (resume.current) pause();
      setHeld(now);
    },
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const to = Number(event.target.value);
      if (held !== null) setHeld(to);
      seek(to);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
    onBlur: release,
    onKeyDown: (event: React.KeyboardEvent) => {
      const { seekShort, seekLong } = settings();
      const by = event.shiftKey ? seekLong : seekShort;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') seekBy(-by);
      else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') seekBy(by);
      else return;
      event.preventDefault();
    },
  };

  return { at, duration, known, done: known ? Math.min(at / duration, 1) : 0, range };
}
