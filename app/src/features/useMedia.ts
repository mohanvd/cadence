import * as React from 'react';
import { useViewStore } from '@/store/viewStore';

/** Follow a media query. */
export function useMedia(query: string): boolean {
  const list = React.useMemo(() => window.matchMedia(query), [query]);
  return React.useSyncExternalStore(
    (changed) => {
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => list.matches,
  );
}

/** Too narrow for the sidebar's words. It becomes a strip of icons. */
export const useNarrow = (): boolean => useMedia('(max-width: 899px)');

/** Wide enough for a queue beside the page. */
const ROOM_FOR_QUEUE = '(min-width: 1180px)';
export const useRoomForQueue = (): boolean => useMedia(ROOM_FOR_QUEUE);

/** Show or hide the queue, whichever way this window shows it. */
export function toggleQueue(): void {
  const { queueOver, setQueueOver, toggleQueue: toggleDocked } = useViewStore.getState();
  if (window.matchMedia(ROOM_FOR_QUEUE).matches) toggleDocked();
  else setQueueOver(!queueOver);
}
