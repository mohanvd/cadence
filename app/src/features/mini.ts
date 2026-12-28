import * as React from 'react';
import { closeMenus } from '@/components/ui/popover';
import { isDesktop, setMiniWindow, setWindowFullscreen, startDragging } from '@/desktop';
import { isMusic, useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';

/** Film at 16:9; music as a bar, or as a sleeve with the song under it. */
export const SHAPES = {
  film: { width: 480, height: 270, resizable: true },
  bar: { width: 480, height: 112, resizable: false },
  tall: { width: 280, height: 390, resizable: false },
} as const;

/** Whether there is a window to make small, and something to show in it. */
export const canMini = (): boolean => isDesktop() && useSession.getState().source !== null;

/** Into the mini player and out of it. */
export async function toggleMini(): Promise<void> {
  const view = useViewStore.getState();
  if (view.mini) {
    view.setMini(false);
    return;
  }
  if (!canMini()) return;
  closeMenus();
  view.setSearch(false);
  view.setSettings(false);
  if (document.fullscreenElement) {
    // The window has to have its own size back before that size is remembered.
    await document.exitFullscreen().catch(() => {});
    await setWindowFullscreen(false);
  }
  view.setMini(true);
}

export const leaveMini = (): void => useViewStore.getState().setMini(false);

/** Keep the window the size of what is in it. */
export function useMiniWindow(): void {
  const source = useSession((state) => state.source);
  const mini = useViewStore((state) => state.mini);
  const tall = useViewStore((state) => state.miniTall);
  const shape = !mini || !source ? null : !isMusic(source) ? 'film' : tall ? 'tall' : 'bar';

  React.useEffect(() => {
    setMiniWindow(shape && SHAPES[shape]);
  }, [shape]);

  // There is nothing left to play in it.
  React.useEffect(() => {
    if (!source) leaveMini();
  }, [source]);
}

/** How far the pointer goes before a press is a drag and not a click. */
const DRAG = 4;

/**
 * Move the window by whatever this is put on.
 *
 * Tauri's own drag regions take the press at once, and a press on the picture
 * is also how a film is paused.
 */
export function useWindowDrag(enabled = true) {
  const from = React.useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (event: React.PointerEvent) => {
      const control = (event.target as Element).closest('button, input');
      from.current = enabled && event.button === 0 && !control ? { x: event.clientX, y: event.clientY } : null;
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!from.current) return;
      const { x, y } = from.current;
      if (Math.hypot(event.clientX - x, event.clientY - y) < DRAG) return;
      from.current = null;
      startDragging();
    },
    onPointerUp: () => {
      from.current = null;
    },
  };
}
