import { pathKey, stemOf } from './identity.ts';
import { fold } from './search.ts';
import { shelvesOf, titleOf, type Shelf, type Video } from './videos.ts';

/** What a watched folder is for, which decides where its films are shown. */
export type Kind = 'films' | 'courses' | 'music';

export interface Episode {
  /** Null where the name gives a number and no season. */
  season: number | null;
  number: number;
}

/* Read from folded names, so the marks between the words, the case and Arabic
   digits have all been dealt with already. */
const EPISODES: readonly RegExp[] = [
  /\bs(\d{1,2}) ?e(\d{1,4})(?!\d)/,
  /\bseason (\d{1,2}) (?:\S+ )?episode (\d{1,4})\b/,
  /\b(\d{1,2})x(\d{2,3})\b/,
  /\b(?:episode|ep) ?()(\d{1,4})\b/,
  /(?:^| )(?:الحلقه|حلقه) ()(\d{1,4})(?!\d)/,
];

/** Which episode a file says it is: `S01E02`, `1x02`, `Episode 3`, `الحلقة 3`. */
export function episodeOf(file: string): Episode | null {
  const name = fold(stemOf(file));
  for (const pattern of EPISODES) {
    const found = pattern.exec(name);
    if (found) return { season: found[1] ? Number(found[1]) : null, number: Number(found[2]) };
  }
  return null;
}

/** Fewer than this many numbered files in a folder are not a series. */
const SERIES = 3;

export const isSeries = (shelf: Shelf): boolean =>
  shelf.videos.filter((video) => episodeOf(video.file)).length >= SERIES;

const LESSON = /(?:^| )(?:lesson|lecture|lec|chapter|unit|module|درس|الدرس|محاضره|المحاضره|حصه|الحصه)(?: |\d|$)/;
const NUMBERED = /^\d{1,3}(?: |$)/;

/**
 * What a folder most likely holds, before anybody has said.
 *
 * Mostly songs is music. Mostly files called lessons, or numbered from the
 * front and not as episodes, is a course. Anything else is films.
 */
export function suggestKind(videos: readonly Video[], songs: number): Kind {
  if (songs > videos.length) return 'music';
  const lessons = videos.filter(({ file }) => {
    const name = fold(stemOf(file));
    return !episodeOf(file) && (LESSON.test(name) || NUMBERED.test(name));
  });
  return videos.length >= SERIES && lessons.length > videos.length / 2 ? 'courses' : 'films';
}

/** Which watched folder a file belongs to. The deepest, where one is inside another. */
export function finder(folders: readonly string[]): (path: string) => string | null {
  const roots = folders
    .map((folder) => ({ folder, key: `${pathKey(folder).replace(/\\+$/, '')}\\` }))
    .sort((a, b) => b.key.length - a.key.length);
  return (path) => {
    const key = pathKey(path);
    return roots.find((root) => key.startsWith(root.key))?.folder ?? null;
  };
}

export interface Sorted {
  /** The kind of every watched folder, said or suggested. */
  kinds: Record<string, Kind>;
  films: Video[];
  series: Shelf[];
  courses: Shelf[];
}

const isKind = (kind: unknown): kind is Kind =>
  kind === 'films' || kind === 'courses' || kind === 'music';

/** Put every film on the page it belongs to. None is left out, whatever its folder holds. */
export function sortOut(
  folders: readonly string[],
  said: Readonly<Record<string, string>>,
  videos: readonly Video[],
  songs: readonly { path: string }[],
): Sorted {
  const find = finder(folders);
  const inside = new Map<string, { videos: Video[]; songs: number }>(
    folders.map((folder) => [folder, { videos: [], songs: 0 }]),
  );
  for (const video of videos) inside.get(find(video.path) ?? '')?.videos.push(video);
  for (const song of songs) {
    const held = inside.get(find(song.path) ?? '');
    if (held) held.songs += 1;
  }

  const kinds: Record<string, Kind> = {};
  for (const [folder, held] of inside) {
    const told = said[folder];
    kinds[folder] = isKind(told) ? told : suggestKind(held.videos, held.songs);
  }

  const sorted: Sorted = { kinds, films: [], series: [], courses: [] };
  for (const shelf of shelvesOf(videos)) {
    const folder = find(shelf.videos[0]!.path);
    if (folder && kinds[folder] === 'courses') sorted.courses.push(shelf);
    else if (isSeries(shelf)) sorted.series.push(shelf);
    else sorted.films.push(...shelf.videos);
  }
  return sorted;
}

/** A lesson's name, without the number that puts it in order. */
export function lessonTitle(file: string): string {
  const title = titleOf(file);
  return title.replace(/^[\d٠-٩]{1,3}\s*[-–._)]*\s*/u, '') || title;
}

/** "Season 1, episode 5". Empty for a file that does not say. */
export function episodeName(file: string): string {
  const episode = episodeOf(file);
  if (!episode) return '';
  return episode.season === null
    ? `Episode ${episode.number}`
    : `Season ${episode.season}, episode ${episode.number}`;
}
