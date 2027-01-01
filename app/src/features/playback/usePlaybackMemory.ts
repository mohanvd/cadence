import * as React from 'react';
import { endMargin } from '@/lib/history';
import { entryOf, useHistoryStore } from '@/store/historyStore';
import { usePlayerStore } from '@/store/playerStore';
import { settings } from '@/store/settingsStore';
import { followSpeed } from '@/store/speedStore';
import { readSaved, save } from '@/store/storage';

const SAVE_INTERVAL_MS = 4000;

/* Seconds. Past this somebody is watching, and is asked before being taken elsewhere. */
const BARELY_BEGUN = 10;

/* Seconds. A mix or a recorded talk is worth going back into. A song is started again. */
const LONG_TRACK = 900;

/** The notice explains something that already happened, so it leaves by itself. */
const NOTICE_MS = 8000;

const VOLUME = 'cadence-volume';
const BOOST = 'cadence-boost';

const savedNumber = (key: string, fallback: number): number => {
  const saved = readSaved(key);
  return typeof saved === 'number' && Number.isFinite(saved) ? saved : fallback;
};

export interface ResumeInfo {
  /** Seconds the saved position is at. */
  from: number;
  /** A film is moved there. A track is only offered it, and starts at the beginning. */
  taken: boolean;
  /** Play from the beginning after all. */
  startOver: () => void;
  /** Go to the saved position. */
  resume: () => void;
}

/** Keep the volume, the boost and the speed from one file, and one launch, to the next. */
export function useSavedLevels(): void {
  React.useEffect(() => {
    const { setVolume, setBoost } = usePlayerStore.getState();
    setVolume(savedNumber(VOLUME, 1));
    setBoost(savedNumber(BOOST, 1));
    const stopSpeed = followSpeed();
    const stop = usePlayerStore.subscribe((now, before) => {
      if (now.volume !== before.volume) save(VOLUME, now.volume);
      if (now.boost !== before.boost) save(BOOST, now.boost);
    });
    return () => {
      stop();
      stopSpeed();
    };
  }, []);
}

/**
 * Pick a file up where it was left, and keep noting how far it has got.
 *
 * A film carries on by itself and offers the beginning. A track does not: half
 * of a song heard yesterday is not a request to skip that half today, and in a
 * queue every such track would jump as it arrived.
 */
export function usePlaybackMemory(key: string): ResumeInfo | null {
  const [resume, setResume] = React.useState<ResumeInfo | null>(null);

  React.useEffect(() => {
    setResume(null);
    /* Read now, before the timer below writes over it. */
    let from = entryOf(key)?.position ?? 0;
    let settled = false;

    /** Go back to where the file was left, or offer to. */
    const goBack = () => {
      const { resume: resumes, resumeAfter } = settings();
      const { currentTime, duration, tracks, seek } = usePlayerStore.getState();
      const at = from;
      if (!resumes || at <= resumeAfter || at >= duration - endMargin(duration)) return;

      // From the tracks: `videoWidth` is still zero while a film's metadata settles.
      // A file that could not be inspected has no tracks, and is taken at its name:
      // a film left at its beginning would have its place written over.
      const picture = tracks.length
        ? tracks.some((track) => track.type === 'video' && track.playable)
        : entryOf(key)?.kind === 'video';
      if (!picture && duration < LONG_TRACK) return;
      const taken = picture && currentTime < BARELY_BEGUN;
      if (taken) seek(at);
      setResume({
        from: at,
        taken,
        resume: () => {
          seek(at);
          setResume(null);
        },
        startOver: () => {
          if (taken) {
            seek(0);
            useHistoryStore.getState().rewind(key);
          }
          setResume(null);
        },
      });
    };

    const settle = ({ duration }: ReturnType<typeof usePlayerStore.getState>) => {
      if (settled || duration <= 0) return;
      settled = true;
      goBack();
    };
    const stop = usePlayerStore.subscribe(settle);

    /* A file that was moved is recognised a moment after it is opened, by which
       time it is usually playing. */
    const stopFinding = useHistoryStore.subscribe(({ found }, before) => {
      if (found === before.found || found?.key !== key) return;
      from = found.position;
      if (settled) goBack();
    });

    const note = () => {
      const { currentTime, duration } = usePlayerStore.getState();
      if (settled && currentTime > 0) useHistoryStore.getState().reach(key, currentTime, duration);
    };
    const timer = window.setInterval(note, SAVE_INTERVAL_MS);
    window.addEventListener('pagehide', note);
    return () => {
      stop();
      stopFinding();
      window.clearInterval(timer);
      window.removeEventListener('pagehide', note);
      note();
    };
  }, [key]);

  React.useEffect(() => {
    // An offer waits to be taken. Only the explanation expires.
    if (!resume?.taken) return undefined;
    const timer = window.setTimeout(() => setResume(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [resume]);

  return resume;
}
