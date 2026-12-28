/**
 * What has been played, and how far it got.
 *
 * One list for both questions. They used to be kept apart, the recent files in
 * one place and the positions in another, each under the file's bare name.
 */

export interface Entry {
  /** From `fileKey`: the whole path, or the address. */
  key: string;
  path?: string;
  url?: string;
  name: string;
  kind: 'video' | 'music';
  /** Seconds. Zero for a file that was finished. */
  position: number;
  duration: number;
  finished: boolean;
  openedAt: number;
  /** Says which file this was after it has moved. Absent until it has been read. */
  fingerprint?: string;
}

/* Kept separately for each kind, so an afternoon of music does not push out the
   film from the night before. */
const KEPT = 200;

const capped = (entries: Entry[]): Entry[] => {
  const seen = { video: 0, music: 0 };
  return entries.filter((entry) => (seen[entry.kind] += 1) <= KEPT);
};

/**
 * How close to the end counts as having finished.
 *
 * Credits are a share of a film rather than a fixed length: two minutes of a
 * feature, and the last few seconds of a clip.
 */
export const endMargin = (duration: number): number =>
  Math.min(Math.max(duration * 0.02, 5), 180);

/** A file was opened: it goes to the front, and keeps its place in itself. */
export function opened(
  entries: readonly Entry[],
  file: Pick<Entry, 'key' | 'path' | 'url' | 'name' | 'kind'>,
  now: number,
): Entry[] {
  const before = entries.find((entry) => entry.key === file.key);
  const entry: Entry = {
    position: 0,
    duration: 0,
    finished: false,
    ...before,
    ...file,
    openedAt: now,
  };
  return capped([entry, ...entries.filter((other) => other.key !== file.key)]);
}

/** How far a file has got. Unknown files are ignored: `opened` comes first. */
export function reached(
  entries: readonly Entry[],
  key: string,
  position: number,
  duration: number,
): Entry[] {
  const finished = position >= duration - endMargin(duration);
  return entries.map((entry) =>
    entry.key === key
      ? { ...entry, duration, position: finished ? 0 : position, finished: finished || entry.finished }
      : entry,
  );
}

/** Note which file is at this path. */
export const identified = (entries: readonly Entry[], key: string, fingerprint: string): Entry[] =>
  entries.map((entry) => (entry.key === key ? { ...entry, fingerprint } : entry));

/**
 * Whether anything is known about how a file was played.
 *
 * A file that was opened and never got going has an entry that says nothing.
 */
export const hasHistory = (entry: Entry | undefined): boolean =>
  entry !== undefined && (entry.duration > 0 || entry.position > 0 || entry.finished);

/** The file at `from` is now the one at `to`, and what was known about it goes too. */
export function moved(entries: readonly Entry[], from: string, to: string): Entry[] {
  const old = entries.find((entry) => entry.key === from);
  if (!old || from === to) return [...entries];
  const { position, duration, finished } = old;
  return entries
    .filter((entry) => entry.key !== from)
    .map((entry) => (entry.key === to ? { ...entry, position, duration, finished } : entry));
}

/** Start a file from the beginning next time. */
export const rewound = (entries: readonly Entry[], key: string): Entry[] =>
  entries.map((entry) => (entry.key === key ? { ...entry, position: 0 } : entry));

export const forgotten = (entries: readonly Entry[], key: string): Entry[] =>
  entries.filter((entry) => entry.key !== key);

/** Films that were left partway, most recent first. */
export const unfinished = (entries: readonly Entry[], after: number): Entry[] =>
  entries.filter((entry) => entry.kind === 'video' && entry.position > after);

/** From 0 to 1, for the line under a picture. */
export const progressOf = (entry: Entry | undefined): number =>
  entry && entry.duration > 0 ? Math.min(entry.position / entry.duration, 1) : 0;

/** Read back a saved list, dropping anything that is not an entry. */
export function restored(saved: unknown): Entry[] {
  if (!Array.isArray(saved)) return [];
  const number = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
  return capped(
    saved.flatMap((raw: Partial<Entry> | null): Entry[] => {
      if (!raw || typeof raw.key !== 'string' || typeof raw.name !== 'string') return [];
      if (typeof raw.path !== 'string' && typeof raw.url !== 'string') return [];
      return [
        {
          key: raw.key,
          ...(typeof raw.path === 'string' ? { path: raw.path } : {}),
          ...(typeof raw.url === 'string' ? { url: raw.url } : {}),
          name: raw.name,
          kind: raw.kind === 'music' ? 'music' : 'video',
          position: number(raw.position),
          duration: number(raw.duration),
          finished: raw.finished === true,
          openedAt: number(raw.openedAt),
          ...(typeof raw.fingerprint === 'string' ? { fingerprint: raw.fingerprint } : {}),
        },
      ];
    }),
  );
}
