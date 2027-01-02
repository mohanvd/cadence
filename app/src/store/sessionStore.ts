import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { folderPlaylist } from '@/desktop';
import type { MediaSourceInput } from '@/engine/types';
import { nameOf } from '@/lib/identity';
import { isSoundOnly } from '@/lib/media';
import * as queue from '@/lib/queue';
import type { Queue, Repeat } from '@/lib/queue';
import { useHistoryStore } from './historyStore';
import { notify } from './noticeStore';
import { useIsPaused, usePlayerStore } from './playerStore';
import { settings } from './settingsStore';
import { readSaved, save } from './storage';
import { useViewStore } from './viewStore';

/**
 * What is playing, and what plays after it.
 *
 * There is one queue. A file opened by itself brings the rest of its folder; a
 * list chosen in the library is itself. They used to be two queues with two
 * sets of rules, and which one a button obeyed depended on how playback began.
 */

interface SessionState {
  source: MediaSourceInput | null;
  queue: Queue;
  /** A folder's queue goes on by itself only if Settings says so. A chosen list always does. */
  from: 'folder' | 'list';
  /** What the queue was made from: an album, a playlist, a folder. */
  label: string;
  /** Which album, artist or playlist that was, as the page that shows it names it. */
  list: string | null;

  openPath: (path: string) => void;
  openUrl: (url: string) => void;
  openFile: (file: File) => void;
  /** Play a list from the library, starting at one of its tracks. */
  playList: (paths: readonly string[], at: number, label: string, list?: string) => void;
  /** The button of a whole list: start it, or pause and go on when it is the one playing. */
  playAll: (paths: readonly string[], label: string, list: string) => void;

  next: () => void;
  previous: () => void;
  jump: (at: number) => void;
  /** The file played to its end. */
  ended: () => void;
  /** The file could not be played. */
  failed: () => void;

  playNext: (paths: readonly string[]) => void;
  append: (paths: readonly string[]) => void;
  removeAt: (at: number) => void;
  moveUpcoming: (from: number, to: number) => void;
  clearUpcoming: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;

  close: () => void;
}

const MODES = 'cadence-queue-modes';
/** Past this many seconds, Previous means the start of this track. */
const RESTART_AFTER = 3;

const REPEATS: Repeat[] = ['off', 'all', 'one'];

function savedModes(): Pick<Queue, 'shuffle' | 'repeat'> {
  const saved = readSaved(MODES) as Partial<Queue> | null;
  return {
    shuffle: saved?.shuffle === true,
    repeat: REPEATS.find((repeat) => repeat === saved?.repeat) ?? 'off',
  };
}

export const useSession = create<SessionState>((set, get) => {
  /** Tracks in a row that would not play, so a dead list stops instead of spinning. */
  let failures = 0;

  /** Load whatever the queue now points at, or start it again if it is already loaded. */
  const play = (next: Queue, rest: Partial<SessionState> = {}) => {
    const path = queue.current(next);
    if (path === null) return;
    const { source } = get();
    if (source?.kind === 'path' && source.path === path && !usePlayerStore.getState().error) {
      set({ queue: next, ...rest });
      usePlayerStore.getState().seek(0);
      usePlayerStore.getState().play();
      return;
    }
    open({ kind: 'path', path, name: nameOf(path) }, next, rest);
  };

  const open = (source: MediaSourceInput, next: Queue, rest: Partial<SessionState> = {}) => {
    /* Before the source, so nothing sees a film playing with nowhere to show it.
       A song plays along the bottom, or fills the window if the last one did. */
    const { view, setPlayer } = useViewStore.getState();
    setPlayer(view.player || !isMusic(source));
    set({ source, queue: next, ...rest });
    useHistoryStore.getState().open(source);
  };

  /* The modes belong to music. A film's folder is played straight through, and
     turning repeat on for an album must not make a season go round. */
  const setModes = (next: Queue) => {
    set({ queue: next });
    const { from, source } = get();
    if (from === 'list' || isMusic(source)) save(MODES, { shuffle: next.shuffle, repeat: next.repeat });
  };

  const alone = (path: string[] = []): Queue => queue.start(queue.EMPTY, path, 0);

  return {
    source: null,
    queue: { ...queue.EMPTY, ...savedModes() },
    from: 'list',
    label: '',
    list: null,

    openPath: (path) => {
      failures = 0;
      play(alone([path]), { from: 'folder', label: '', list: null });
      // The folder follows once it has been read. The film does not wait for it.
      void folderPlaylist(path).then((beside) => {
        if (get().from === 'folder') set((state) => ({ queue: queue.adopt(state.queue, beside) }));
      });
    },

    openUrl: (url) => {
      failures = 0;
      const name = decodeName(url);
      open({ kind: 'url', url, name }, alone(), { from: 'folder', label: '', list: null });
    },

    openFile: (file) => {
      failures = 0;
      open({ kind: 'file', file, name: file.name }, alone(), { from: 'folder', label: '', list: null });
    },

    playList: (paths, at, label, list) => {
      if (paths.length === 0) return;
      failures = 0;
      play(queue.start({ ...queue.EMPTY, ...savedModes() }, paths, at), { from: 'list', label, list: list ?? null });
    },

    playAll: (paths, label, list) => {
      if (get().source && get().list === list) {
        usePlayerStore.getState().togglePlay();
        return;
      }
      // Shuffled, the first is as much a matter of chance as the rest.
      const first = savedModes().shuffle ? Math.floor(Math.random() * paths.length) : 0;
      get().playList(paths, first, label, list);
    },

    next: () => {
      const moved = queue.next(get().queue);
      if (moved) play(moved);
    },

    previous: () => {
      const { currentTime, seek } = usePlayerStore.getState();
      const moved = currentTime > RESTART_AFTER ? null : queue.previous(get().queue);
      if (moved) play(moved);
      else seek(0);
    },

    jump: (at) => {
      const moved = queue.jump(get().queue, at);
      if (moved) play(moved);
    },

    ended: () => {
      failures = 0;
      const { from } = get();
      if (from === 'folder' && !settings().autoAdvance) return;
      const after = queue.finished(get().queue);
      if (after) play(after.queue);
    },

    failed: () => {
      const { from, queue: now, source } = get();
      if (!source) return;
      if (from !== 'list') {
        // A film says why on its own screen, and waits. A song has no screen.
        if (isMusic(source)) notify(`Could not play ${source.name}`);
        return;
      }
      failures += 1;
      const moved = failures < now.items.length ? queue.next(now) : null;
      notify(`Could not play ${source.name}`);
      if (moved) play(moved);
    },

    playNext: (paths) => {
      const { source, queue: now } = get();
      if (!source) get().playList(paths, 0, '');
      else set({ queue: queue.insertNext(now, paths) });
    },
    append: (paths) => {
      const { source, queue: now } = get();
      if (!source) get().playList(paths, 0, '');
      else set({ queue: queue.append(now, paths) });
    },
    removeAt: (at) => set((state) => ({ queue: queue.removeAt(state.queue, at) })),
    moveUpcoming: (from, to) =>
      set((state) => ({ queue: queue.moveUpcoming(state.queue, from, to) })),
    clearUpcoming: () =>
      set(({ queue: now }) => {
        const playing = queue.current(now);
        return { queue: queue.start(now, playing ? [playing] : [], 0) };
      }),
    toggleShuffle: () => setModes(queue.setShuffle(get().queue, !get().queue.shuffle)),
    cycleRepeat: () => {
      const { queue: now } = get();
      setModes({ ...now, repeat: REPEATS[(REPEATS.indexOf(now.repeat) + 1) % REPEATS.length]! });
    },

    close: () => {
      set({ source: null, queue: { ...queue.EMPTY, ...savedModes() }, from: 'list', label: '', list: null });
      useViewStore.getState().forgetPlayer();
    },
  };
});

function decodeName(url: string): string {
  const last = url.split(/[?#]/)[0]!.split('/').filter(Boolean).pop() ?? url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** What the transport draws. */
export const useQueueControls = () =>
  useSession(
    useShallow((state) => ({
      shuffle: state.queue.shuffle,
      repeat: state.queue.repeat,
      hasNext: queue.hasNext(state.queue),
      hasPrevious: queue.hasPrevious(state.queue),
      index: queue.playingAt(state.queue) + 1,
      total: state.queue.items.length,
      next: state.next,
      previous: state.previous,
      toggleShuffle: state.toggleShuffle,
      cycleRepeat: state.cycleRepeat,
    })),
  );

/** Whether this is the list that is playing, and not only the one that was. */
export const useIsListPlaying = (list: string): boolean => {
  const chosen = useSession((state) => state.source !== null && state.list === list);
  const paused = useIsPaused();
  return chosen && !paused;
};

/** The path that is playing, or null. */
export const usePlayingPath = (): string | null =>
  useSession((state) => (state.source?.kind === 'path' ? state.source.path : null));

/** Music plays along the bottom of the window. Anything else fills it. */
export const isMusic = (source: MediaSourceInput | null): boolean =>
  source !== null && isSoundOnly(source.name);
