import * as React from 'react';
import { useEngine, usePlayerStore } from '@/store/playerStore';
import { subtitlesBeside } from '@/desktop';
import { describeBeside, type SubtitleBeside } from '@/lib/beside';
import { describeTrack } from '@/lib/format';
import { nameOf } from '@/lib/identity';
import { isSoundOnly } from '@/lib/media';
import { reasonOf } from '@/store/noticeStore';
import type { MediaTrack } from '@/engine/types';

import { useBookmarks } from '@/hooks/useBookmarks';
import { useEqualizer, EQ_PRESETS } from '@/hooks/useEqualizer';
import { useSleepTimer } from '@/hooks/useSleepTimer';
import { useSubtitles } from '@/hooks/useSubtitles';
import { useVideoFilters, FILTER_PRESETS } from '@/hooks/useVideoFilters';
import { useZoomPan } from '@/hooks/useZoomPan';

export interface PlayerFeatureOptions {
  /** From `fileKey`, for what is kept about this file. */
  fileKey: string;
  /** The file's own name, which is all older versions knew it by. */
  name: string;
  /** Null for a file that is not on a disk. */
  path: string | null;
  onToast: (message: string) => void;
}

/**
 * Instantiates every optional player feature and wires the cross-cutting
 * behaviour that used to live inline in the old `Player` component.
 */
export function usePlayerFeatures({ fileKey, name, path, onToast }: PlayerFeatureOptions) {
  // A new one for every file, and for a file that another engine takes over.
  const engine = useEngine();

  const bookmarks = useBookmarks(fileKey, name, path);
  const subtitles = useSubtitles(engine);
  const equalizer = useEqualizer(engine);
  const filters = useVideoFilters();
  const zoomPan = useZoomPan();

  const sleepTimer = useSleepTimer(
    React.useCallback(() => {
      usePlayerStore.getState().pause();
      onToast('Sleep timer ended');
    }, [onToast]),
  );

  const [loop, setLoop] = React.useState(false);

  React.useEffect(() => {
    engine?.setLoop(loop);
  }, [loop, engine]);

  /** Clear file-scoped state when the source changes. */
  React.useEffect(() => {
    subtitles.clear();
    // Intentionally keyed only on the file: re-running on hook identity would
    // wipe subtitles the moment any unrelated state changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);

  /** Subtitle files named after the film. Listed, and never switched on by themselves. */
  const [beside, setBeside] = React.useState<SubtitleBeside[]>([]);
  React.useEffect(() => {
    setBeside([]);
    if (!path || isSoundOnly(path)) return undefined;
    let gone = false;
    void subtitlesBeside(path).then((found) => {
      if (!gone) setBeside(describeBeside(path, found));
    });
    return () => {
      gone = true;
    };
  }, [path]);

  const selectSubtitleBeside = React.useCallback(
    async (file: SubtitleBeside) => {
      const { ok, error } = await subtitles.loadFile(file.path, file.name);
      if (!ok && error) onToast(error);
    },
    [subtitles, onToast],
  );

  const addBookmarkAtPlayhead = React.useCallback(async () => {
    if (!engine) return;
    await bookmarks.add(engine.now());
    onToast('Bookmark added');
  }, [bookmarks, onToast, engine]);

  const takeScreenshot = React.useCallback(async () => {
    try {
      if (await engine?.capture()) onToast('Screenshot saved');
    } catch (err) {
      onToast(reasonOf(err));
    }
  }, [onToast, engine]);

  /** Show a subtitle file the viewer chose, or dropped on the film. */
  const loadSubtitleFile = React.useCallback(
    async (path: string) => {
      const name = nameOf(path);
      const { ok, error } = await subtitles.loadFile(path, name, 'file');
      if (ok) onToast(`Subtitles loaded, ${name}`);
      else if (error) onToast(error);
    },
    [subtitles, onToast],
  );

  /**
   * Show a subtitle track that is inside the file being played.
   *
   * The path comes from the store rather than from the caller because only one
   * file is open, and a menu that had to be told which film it belonged to
   * could be told the wrong one.
   */
  const selectSubtitleTrack = React.useCallback(
    async (track: MediaTrack) => {
      const source = usePlayerStore.getState().source;
      if (source?.kind !== 'path') {
        onToast('Subtitles inside a file need the file itself, not a link');
        return;
      }
      const name = describeTrack(track);
      const index = Number(track.id);
      const { ok, error } =
        track.pictures || track.script
          ? await subtitles.loadDrawn(source.path, index, name, track.script ? 'script' : 'pictures')
          : await subtitles.loadEmbedded(source.path, index, name);
      if (!ok && error) onToast(error);
    },
    [subtitles, onToast],
  );

  return {
    bookmarks,
    subtitles,
    // The preset lists are module constants in the original hooks; attaching
    // them here means the UI has one object to consume per feature.
    equalizer: { ...equalizer, presets: EQ_PRESETS },
    filters: { ...filters, presets: FILTER_PRESETS },
    zoomPan,
    sleepTimer,
    loop,
    toggleLoop: React.useCallback(() => setLoop((v) => !v), []),
    addBookmarkAtPlayhead,
    takeScreenshot,
    loadSubtitleFile,
    selectSubtitleTrack,
    subtitlesBeside: beside,
    selectSubtitleBeside,
  };
}

export type PlayerFeatures = ReturnType<typeof usePlayerFeatures>;
