import * as React from 'react';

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
export const useRoomForQueue = (): boolean => useMedia('(min-width: 1180px)');
