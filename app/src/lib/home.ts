import type { Entry } from './history.ts';
import { pathKey } from './identity.ts';
import type { Album } from './library.ts';
import type { Sorted } from './kinds.ts';
import type { Shelf, Video } from './videos.ts';

/** Something to go on with: a film, or where a series or a course has got to. */
export interface Going {
  key: string;
  kind: 'film' | 'series' | 'course';
  /** The file to play, which may be in no watched folder and have no record. */
  path: string | null;
  url: string | null;
  name: string;
  duration: number;
  /** Seconds in. Zero for an episode that has not been started. */
  position: number;
  shelf: Shelf | null;
  /** Its place in the shelf, from 1. */
  number: number;
  version?: number;
}

/**
 * What to go on with, most recent first.
 *
 * One entry for a whole series or course: the episode that was left partway,
 * or the one after the last that was finished. A series with nothing after
 * that is over, and is not here.
 */
export function goingOn(entries: readonly Entry[], sorted: Sorted, after: number): Going[] {
  const shelves = new Map<string, { shelf: Shelf; at: number; kind: 'series' | 'course' }>();
  for (const [kind, list] of [['series', sorted.series], ['course', sorted.courses]] as const) {
    for (const shelf of list) {
      shelf.videos.forEach((video, at) => shelves.set(pathKey(video.path), { shelf, at, kind }));
    }
  }
  const known = new Map(entries.map((entry) => [entry.key, entry]));
  const started = (entry: Entry | undefined): boolean => (entry?.position ?? 0) > after;

  const going: Going[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.kind !== 'video') continue;
    const place = shelves.get(entry.key);
    if (!place) {
      if (!started(entry)) continue;
      going.push({
        key: entry.key,
        kind: 'film',
        path: entry.path ?? null,
        url: entry.url ?? null,
        name: entry.name,
        duration: entry.duration,
        position: entry.position,
        shelf: null,
        number: 0,
      });
      continue;
    }

    const { shelf, kind } = place;
    if (seen.has(shelf.id)) continue;
    seen.add(shelf.id);
    let { at } = place;
    if (!started(entry) && entry.finished) {
      at += 1;
      while (at < shelf.videos.length && known.get(pathKey(shelf.videos[at]!.path))?.finished) at += 1;
    }
    const video = shelf.videos[at];
    if (!video) continue;
    const there = known.get(pathKey(video.path));
    going.push({
      key: pathKey(video.path),
      kind,
      path: video.path,
      url: null,
      name: video.file,
      duration: video.duration || there?.duration || 0,
      position: started(there) ? there!.position : 0,
      shelf,
      number: at + 1,
      version: video.modified,
    });
  }
  return going;
}

/** The episode or lesson a shelf should be opened at. The first, if none was played. */
export function nextIn(shelf: Shelf, entries: readonly Entry[], sorted: Sorted, after: number): number {
  const found = goingOn(entries, sorted, after).find((going) => going.shelf?.id === shelf.id);
  return found ? found.number - 1 : 0;
}

export type Fresh =
  | { kind: 'film'; key: string; added: number; video: Video }
  | { kind: 'series' | 'course'; key: string; added: number; shelf: Shelf; fresh: Video[] }
  | { kind: 'album'; key: string; added: number; album: Album };

const WEEK = 7 * 24 * 60 * 60;

/** What arrived in the last seven days, newest first. `now` is in seconds. */
export function addedThisWeek(sorted: Sorted, albums: readonly Album[], now: number): Fresh[] {
  const since = now - WEEK;
  const recent = (video: Video) => video.added > since;
  const newest = (videos: readonly Video[]) => Math.max(...videos.map((video) => video.added));
  const fresh: Fresh[] = sorted.films
    .filter(recent)
    .map((video) => ({ kind: 'film', key: video.path, added: video.added, video }));
  for (const [kind, list] of [['series', sorted.series], ['course', sorted.courses]] as const) {
    for (const shelf of list) {
      const videos = shelf.videos.filter(recent);
      if (videos.length > 0) {
        fresh.push({ kind, key: shelf.id, added: newest(videos), shelf, fresh: videos });
      }
    }
  }
  for (const album of albums) {
    if (album.added > since) fresh.push({ kind: 'album', key: album.id, added: album.added, album });
  }
  return fresh.sort((a, b) => b.added - a.added);
}

/** The records played lately, each once, most recent first. */
export function playedLately(entries: readonly Entry[], albums: readonly Album[]): Album[] {
  const byPath = new Map<string, Album>();
  for (const album of albums) for (const song of album.songs) byPath.set(pathKey(song.path), album);
  const played = new Set<Album>();
  for (const entry of entries) {
    const album = entry.kind === 'music' ? byPath.get(entry.key) : undefined;
    if (album) played.add(album);
  }
  return [...played];
}
