import * as React from 'react';
import { usePlayerStore } from '@/store/playerStore';

export interface Section {
  from: number | null;
  /** Null until the end has been marked. Nothing goes round before then. */
  to: number | null;
}

const NONE: Section = { from: null, to: null };

/* Seconds. Anything shorter is a double press, and goes round too fast to hear. */
const SHORTEST = 1;

/**
 * A part of a recording to go round and round.
 *
 * One button, pressed three times: where it starts, where it ends, enough.
 */
export function useSection(key: string): Section & { mark: () => void } {
  const [section, setSection] = React.useState(NONE);

  React.useEffect(() => setSection(NONE), [key]);

  const { from, to } = section;
  React.useEffect(() => {
    if (from === null || to === null) return undefined;
    return usePlayerStore.subscribe((now, before) => {
      // Only when it is played past. Somebody who seeks beyond the end has left.
      const past = before.currentTime < to && now.currentTime >= to;
      if (past && !now.seeking && now.currentTime - to < SHORTEST * 2) now.seek(from);
    });
  }, [from, to]);

  const mark = React.useCallback(() => {
    const now = usePlayerStore.getState().currentTime;
    setSection((was) => {
      if (was.from === null) return { from: now, to: null };
      if (was.to !== null) return NONE;
      return now - was.from < SHORTEST ? { from: now, to: null } : { from: was.from, to: now };
    });
  }, []);

  return { ...section, mark };
}
