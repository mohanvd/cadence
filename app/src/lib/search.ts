/**
 * Finding things by typing part of their name.
 *
 * What is typed and what is on the disk are both folded to the same plain form
 * first, so the keyboard somebody has does not decide what they can find:
 * "bjork" finds Björk, "احمد" finds أحمد, "dont stop" finds Don't Stop.
 */

/** Letters that Unicode does not take apart into a base and a mark. */
const PLAIN: Record<string, string> = {
  ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', æ: 'ae', œ: 'oe', ß: 'ss', ı: 'i',
  // Arabic spellings of one sound, which people type interchangeably.
  ٱ: 'ا', ى: 'ي', ة: 'ه', ک: 'ك', ی: 'ي', ـ: '',
};
const SPECIAL = new RegExp(`[${Object.keys(PLAIN).join('')}]`, 'g');

export function fold(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .replace(SPECIAL, (letter) => PLAIN[letter] ?? letter)
      .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
      // Dropped, not spaced: "don't" is one word.
      .replace(/['’‘`´]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  );
}

/** Folded text to look in, most telling first, each worth less than the last. */
export type Index = readonly string[];

export const indexOf = (...fields: (string | null | undefined)[]): Index =>
  fields.map((field) => (field ? fold(field) : ''));

/**
 * How well an entry answers a query, or 0 if it does not.
 *
 * Every word has to be found, though not all in the same field: "auva light"
 * finds First Light by Auva. A word that starts a word beats one buried in the
 * middle, and a match in the name beats one in the album it came from.
 */
export function score(index: Index, query: string): number {
  if (!query) return 0;
  let total = 0;
  for (const word of query.split(' ')) {
    let best = 0;
    for (let at = 0; at < index.length; at += 1) {
      const text = index[at]!;
      const found = text.indexOf(word);
      if (found === -1) continue;
      const starts = found === 0 || text.includes(` ${word}`);
      best = Math.max(best, (index.length - at) * (starts ? 2 : 1));
    }
    if (best === 0) return 0;
    total += best;
  }
  const name = index[0] ?? '';
  if (name === query) total += 40;
  else if (name.startsWith(query)) total += 20;
  return total;
}

export interface Hit<T> {
  entry: T;
  score: number;
}

/** The entries that match, best first; equals keep the order they came in. */
export function search<T>(
  entries: readonly T[],
  indexed: (entry: T) => Index,
  query: string,
  limit = Infinity,
): Hit<T>[] {
  const wanted = fold(query);
  if (!wanted) return [];
  const hits: Hit<T>[] = [];
  for (const entry of entries) {
    const found = score(indexed(entry), wanted);
    if (found > 0) hits.push({ entry, score: found });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

/** Entries of one kind, under one heading. */
export interface Shelf<T> {
  title: string;
  entries: readonly T[];
}

/**
 * Look in several kinds at once: the few best of each, and the kind with the
 * best match first.
 *
 * Every index has to have the same number of fields, or a match in one kind is
 * worth more than the same match in another.
 */
export function searchAll<T extends { index: Index }>(
  shelves: readonly Shelf<T>[],
  query: string,
  limit: number,
): Shelf<T>[] {
  return shelves
    .map(({ title, entries }) => ({ title, hits: search(entries, (entry) => entry.index, query, limit) }))
    .filter(({ hits }) => hits.length > 0)
    .sort((a, b) => b.hits[0]!.score - a.hits[0]!.score)
    .map(({ title, hits }) => ({ title, entries: hits.map((hit) => hit.entry) }));
}

/** The address of something to play, if that is all that was typed. */
export function linkIn(text: string): string | null {
  const link = text.trim();
  if (!/^https?:\/\/\S+$/i.test(link) || !URL.canParse(link)) return null;
  return link;
}
