import { readSaved, save } from './storage';

const KEY = 'cadence-adopted';

/**
 * Whether what 0.10 and earlier kept under a bare file name may be taken now.
 *
 * True once for each name. The first file of that name to be opened gets what
 * was saved, and later ones with the same name start clean. The old values are
 * copied and left where they are, so an older Cadence run afterwards finds them.
 */
export function adoptable(what: 'position' | 'bookmarks', name: string): boolean {
  const saved = readSaved(KEY);
  const taken = Array.isArray(saved) ? (saved as string[]) : [];
  const mark = `${what}:${name}`;
  if (taken.includes(mark)) return false;
  save(KEY, [...taken, mark]);
  return true;
}
