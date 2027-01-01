import * as React from 'react';
import { usePlayerStore } from '@/store/playerStore';
import { usePlaysStore } from '@/store/playsStore';

/** Half a song, or this many seconds of a long one, is having played it. */
const LONG_ENOUGH = 240;

/** Longer than this between two reports is a jump, and was not listened to. */
const STEP = 2;

/** Count a song once enough of it has been heard, and again if it goes round. */
export function usePlayCount(key: string | null): void {
  React.useEffect(() => {
    if (key === null) return undefined;
    let heard = 0;
    let counted = false;
    return usePlayerStore.subscribe((now, before) => {
      const step = now.currentTime - before.currentTime;
      if (step === 0 || now.duration <= 0) return;
      if (counted && step < 0 && now.currentTime < 1) {
        heard = 0;
        counted = false;
      }
      if (counted || step < 0 || step > STEP * Math.max(now.rate, 1)) return;
      heard += step;
      if (heard < Math.min(now.duration / 2, LONG_ENOUGH)) return;
      counted = true;
      usePlaysStore.getState().add(key);
    });
  }, [key]);
}
