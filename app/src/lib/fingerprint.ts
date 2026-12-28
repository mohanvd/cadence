/**
 * Finding where a file was before it was renamed or moved.
 *
 * What a fingerprint is made of is decided in one place, `fingerprint.rs` in
 * the shell. Here it is only ever compared.
 */

/** Something kept about a file: a place in the history, or a bookmark. */
export interface Kept {
  path?: string;
  fingerprint?: string;
}

/**
 * The older record that belongs to the file now at `path`, or null.
 *
 * Only a file that is really gone from its old path has moved. One that is
 * still there has been copied, and one on an unplugged drive will be back; both
 * keep what they have. `isGone` answers for a path, and false when it is not
 * sure. Records are tried in the order given.
 */
export async function movedHere<T extends Kept>(
  records: readonly T[],
  path: string,
  fingerprint: string,
  isGone: (path: string) => Promise<boolean>,
): Promise<T | null> {
  const asked = new Set<string>();
  for (const record of records) {
    if (!record.path || record.fingerprint !== fingerprint) continue;
    if (record.path === path || asked.has(record.path)) continue;
    asked.add(record.path);
    if (await isGone(record.path)) return record;
  }
  return null;
}
