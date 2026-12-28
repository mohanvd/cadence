import { folderOf, nameOf, pathKey, stemOf } from './identity.ts';
import { byName } from './library.ts';

/** A film in a watched folder. */
export interface Video {
  path: string;
  file: string;
  duration: number;
  width: number;
  height: number;
  modified: number;
  /** When the file arrived on this disk, in seconds. Zero until the next scan. */
  added: number;
  size: number;
}

/** The films that sit together in one folder. */
export interface Shelf {
  id: string;
  name: string;
  /** The name without the season, for where that is said beside it. */
  show: string;
  folder: string;
  videos: Video[];
}

/* Where the name of a film ends and the notes of whoever ripped it begin. */
const RELEASE =
  /^(?:\d{3,4}[pi]|4k|uhd|hdr(?:10)?|x26[45]|h26[45]|hevc|avc|xvid|blu-?ray|b[dr]rip|web-?(?:dl|rip)?|hdtv|dvdrip|remux|proper|repack|amzn|nf|aac.*|ddp?.*|dts.*|10bit)$/i;

/**
 * A film's name, without what its release added to it.
 *
 * `The.Wire.S01E02.1080p.BluRay.x264-GROUP.mkv` is called "The Wire S01E02".
 * Only names written that way, with dots or underscores for spaces, are touched:
 * one that already has spaces was named by a person.
 */
export function titleOf(file: string): string {
  const stem = stemOf(file);
  if (/\s/.test(stem) || !/[._]/.test(stem)) return stem;
  const words = stem.split(/[._]+/).filter(Boolean);
  const end = words.findIndex((word, index) => index > 0 && RELEASE.test(word.split('-')[0]!));
  return (end === -1 ? words : words.slice(0, end)).join(' ') || stem;
}

export type VideoOrder = 'folder' | 'title' | 'added' | 'duration';

const ORDERS: Record<VideoOrder, (a: Video, b: Video) => number> = {
  folder: (a, b) => byName(folderOf(a.path), folderOf(b.path)) || byName(a.file, b.file),
  title: (a, b) => byName(a.file, b.file),
  added: (a, b) => b.added - a.added,
  duration: (a, b) => b.duration - a.duration,
};

export const sortVideos = (videos: readonly Video[], order: VideoOrder): Video[] =>
  [...videos].sort(ORDERS[order]);

/**
 * Films by the folder they are in.
 *
 * A folder that only holds discs or seasons is named with the one above it:
 * "Season 1" means nothing on a shelf of nine of them.
 */
export function shelvesOf(videos: readonly Video[]): Shelf[] {
  const shelves = new Map<string, Shelf>();
  for (const video of sortVideos(videos, 'folder')) {
    const folder = folderOf(video.path);
    const id = pathKey(folder);
    let shelf = shelves.get(id);
    if (!shelf) {
      const name = nameOf(folder) || folder;
      const above = nameOf(folderOf(folder));
      const vague = /^(?:season|series|disc|disk|cd|dvd|part|volume|vol|s)\s*\.?\s*\d+$/i.test(name);
      shelf =
        vague && above
          ? { id, name: `${above}, ${name}`, show: above, folder, videos: [] }
          : { id, name, show: name, folder, videos: [] };
      shelves.set(id, shelf);
    }
    shelf.videos.push(video);
  }
  return [...shelves.values()].sort((a, b) => byName(a.name, b.name));
}

/** What to call the size of the picture. Empty when it is not known. */
export function qualityOf({ width, height }: Pick<Video, 'width' | 'height'>): string {
  if (!width || !height) return '';
  // By width as well: a wide film mastered at 1920 is 1080p however much of it is black bars.
  if (width >= 3200 || height >= 2000) return '4K';
  if (width >= 2400 || height >= 1400) return '1440p';
  if (width >= 1800 || height >= 1000) return '1080p';
  if (width >= 1200 || height >= 700) return '720p';
  return 'SD';
}
