import { create } from 'zustand';
import { fileFingerprint, fileIsGone } from '@/desktop';
import type { MediaSourceInput } from '@/engine/types';
import { movedHere } from '@/lib/fingerprint';
import { forgotten, hasHistory, identified, moved, opened, reached, restored, rewound, type Entry } from '@/lib/history';
import { fileKey, nameOf, pathKey } from '@/lib/identity';
import { isSoundOnly } from '@/lib/media';
import { adoptable } from './adopted';
import { usePlaysStore } from './playsStore';
import { forget, readSaved, save } from './storage';

const KEY = 'cadence-history';
const OLD_RECENT = 'cadence-recent-files';
const OLD_POSITION = 'cadence-position-';

interface HistoryState {
  /** Most recent first. */
  entries: Entry[];
  /** The last file found to have been moved, and how far it had got at its old path. */
  found: { key: string; position: number } | null;
  open: (source: MediaSourceInput) => void;
  /** Note how far a file has got. */
  reach: (key: string, position: number, duration: number) => void;
  /** Play it from the beginning next time. */
  rewind: (key: string) => void;
  remove: (key: string) => void;
  clear: () => void;
}

/**
 * Where a file was left by 0.10 and earlier, which knew files by bare name.
 *
 * Asked when a file of that name is first opened and not all at once: a name
 * alone does not say which file it was.
 */
function oldPosition(name: string): number {
  const saved = readSaved(OLD_POSITION + name.replace(/[^a-zA-Z0-9_.-]/g, '_')) as {
    position?: unknown;
  } | null;
  const position = saved?.position;
  if (typeof position !== 'number' || !(position > 0)) return 0;
  return adoptable('position', name) ? position : 0;
}

/** The recent files from 0.10 and earlier. Those without a path cannot be opened, and go. */
function migrated(): Entry[] {
  const recent = readSaved(OLD_RECENT);
  if (!Array.isArray(recent)) return [];
  return restored(
    recent
      .filter((old) => old?.path || old?.url)
      .map((old: { name: string; path?: string; url?: string; openedAt?: number }) => ({
        ...old,
        key: old.path ? pathKey(old.path) : old.url,
        kind: isSoundOnly(old.name) ? 'music' : 'video',
        position: oldPosition(old.name),
      })),
  );
}

/** Forgetting the history forgets what older versions kept of it as well. */
function forgetOld(): void {
  forget(OLD_RECENT);
  for (const key of Object.keys(localStorage)) if (key.startsWith(OLD_POSITION)) forget(key);
}

export const useHistoryStore = create<HistoryState>((set, get) => {
  const commit = (entries: Entry[]) => {
    set({ entries });
    save(KEY, entries);
  };

  const saved = readSaved(KEY);
  const entries = saved === null ? migrated() : restored(saved);
  if (saved === null) save(KEY, entries);

  /**
   * Read a file's fingerprint and see whether it was known by another path.
   *
   * Nothing waits for this. The file is already opening, and on a slow disk it
   * is playing before there is an answer.
   */
  const recognise = async (key: string, path: string, isNew: boolean) => {
    const fingerprint = await fileFingerprint(path);
    if (!fingerprint) return;
    commit(identified(get().entries, key, fingerprint));
    if (!isNew) return;
    const from = await movedHere(get().entries.filter(hasHistory), path, fingerprint, fileIsGone);
    // Either may have been taken out of the history while the disk was thinking.
    const has = (wanted: string) => get().entries.some((entry) => entry.key === wanted);
    if (!from || !has(from.key) || !has(key)) return;
    commit(moved(get().entries, from.key, key));
    usePlaysStore.getState().move(from.key, key);
    set({ found: { key, position: from.position } });
  };

  return {
    entries,
    found: null,

    open: (source) => {
      // A file with no path is one a browser handed over, and cannot be opened again.
      if (source.kind === 'file') return;
      const key = fileKey(source);
      const before = get().entries.find((entry) => entry.key === key);
      let next = opened(
        get().entries,
        {
          key,
          name: source.kind === 'path' ? nameOf(source.path) : source.name,
          kind: isSoundOnly(source.name) ? 'music' : 'video',
          ...(source.kind === 'path' ? { path: source.path } : { url: source.url }),
        },
        Date.now(),
      );
      const old = before ? 0 : oldPosition(source.name);
      if (old > 0) {
        next = next.map((entry) => (entry.key === key ? { ...entry, position: old } : entry));
      }
      commit(next);
      if (source.kind === 'path') void recognise(key, source.path, !hasHistory(before));
    },

    reach: (key, position, duration) => commit(reached(get().entries, key, position, duration)),
    rewind: (key) => commit(rewound(get().entries, key)),
    remove: (key) => commit(forgotten(get().entries, key)),
    clear: () => {
      commit([]);
      forgetOld();
      usePlaysStore.getState().clear();
    },
  };
});

export const entryOf = (key: string): Entry | undefined =>
  useHistoryStore.getState().entries.find((entry) => entry.key === key);
