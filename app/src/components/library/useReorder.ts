import * as React from 'react';

const STARTS_AFTER = 5;

export interface Reorder {
  /** The row being carried, or -1. */
  from: number;
  /** Where it would land, or -1. */
  to: number;
  onPointerDown: (event: React.PointerEvent, at: number) => void;
}

/**
 * Drag a row to another place, with pointer events.
 *
 * Not the browser's own drag and drop: the shell takes those events for files
 * dropped on the window, and on Windows the page never sees them.
 */
export function useReorder(
  list: React.RefObject<HTMLElement | null>,
  /** The place at this height, counted from the top of the list. */
  placeAt: (y: number) => number,
  count: number,
  onMove: ((from: number, to: number) => void) | undefined,
): Reorder {
  const [carried, setCarried] = React.useState({ from: -1, to: -1 });
  const stop = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (event: React.PointerEvent, from: number) => {
    if (!onMove || event.button !== 0 || event.ctrlKey || event.shiftKey) return;
    const startY = event.clientY;
    let to = -1;

    const move = (now: PointerEvent) => {
      const top = list.current?.getBoundingClientRect().top;
      if (top === undefined) return;
      if (to === -1 && Math.abs(now.clientY - startY) < STARTS_AFTER) return;
      to = Math.min(Math.max(placeAt(now.clientY - top), 0), count - 1);
      setCarried({ from, to });
    };
    const finish = (drop: boolean) => {
      stop.current?.();
      setCarried({ from: -1, to: -1 });
      if (drop && to !== -1 && to !== from) onMove(from, to);
    };
    const up = () => finish(true);
    const key = (now: KeyboardEvent) => {
      if (now.key !== 'Escape') return;
      now.preventDefault();
      now.stopPropagation();
      finish(false);
    };
    const cancel = () => finish(false);

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      stop.current = null;
    };
  };

  return { ...carried, onPointerDown };
}

/** The line that shows where a carried row would land. */
export function dropLine(reorder: Reorder, at: number): 'above' | 'below' | null {
  if (reorder.from === -1 || at !== reorder.to || reorder.to === reorder.from) return null;
  return reorder.to < reorder.from ? 'above' : 'below';
}
