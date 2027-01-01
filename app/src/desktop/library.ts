import type { Song } from '@/lib/library';
import type { Video } from '@/lib/videos';
import { ask, call, on } from './core';

export interface LibraryIndex {
  folders: string[];
  /** What a folder was said to hold. Folders nobody has spoken for are absent. */
  kinds: Record<string, string>;
  songs: Song[];
  videos: Video[];
}

/** What a scan did. `changed` is false when nothing on disk was different. */
export interface ScanReport {
  songs: number;
  videos: number;
  changed: boolean;
  /** Watched folders that could not be read, an unplugged drive for one. */
  missing: string[];
}

export interface ScanProgress {
  done: number;
  total: number;
}

export const libraryIndex = (): Promise<LibraryIndex> =>
  ask<LibraryIndex>('library_index', { folders: [], kinds: {}, songs: [], videos: [] });

/** Watch a folder. False when another watched folder already covers it. */
export const libraryWatch = (folder: string): Promise<boolean> => call('library_watch', { folder });
export const libraryUnwatch = (folder: string): Promise<void> => call('library_unwatch', { folder });

export const libraryKind = (folder: string, kind: string): Promise<void> =>
  call('library_kind', { folder, kind });

/** Walk the watched folders. Files that have not changed are not read again. */
export const libraryScan = (): Promise<ScanReport> => call('library_scan');
export const onLibraryScan = (handler: (progress: ScanProgress) => void): (() => void) =>
  on('library-scan', handler);

/** One file's tags, for a track that is playing but was never scanned. */
export const musicTags = (path: string): Promise<Song | null> =>
  ask<Song | null>('music_tags', null, { path });

/** How songs are stored. The depth and rate are only there for a lossless kind. */
export interface SongFormat {
  name: string;
  bits: number | null;
  rate: number | null;
}

/** Null when these are not all stored the same way. */
export const musicFormat = (paths: string[]): Promise<SongFormat | null> =>
  ask<SongFormat | null>('music_format', null, { paths });

/** A hue and chroma in OKLCH, or null for a sleeve with no clear colour. */
export const musicColour = (path: string): Promise<{ hue: number; chroma: number } | null> =>
  ask<{ hue: number; chroma: number } | null>('music_colour', null, { path });

export const playsAll = (): Promise<Record<string, number>> => ask('plays_all', {});
export const playsAdd = (key: string): Promise<void> => call('plays_add', { key });
export const playsMove = (from: string, to: string): Promise<void> => call('plays_move', { from, to });
export const playsClear = (): Promise<void> => call('plays_clear');

/**
 * Write tags, and optionally a sleeve, into files.
 *
 * A tag left out is left alone; one present but empty is cleared.
 */
export const musicWrite = (
  paths: string[],
  tags: Record<string, string>,
  cover: string | null = null,
): Promise<Song[]> => call('music_write', { paths, tags, cover });

export interface Playlist {
  id: string;
  name: string;
  paths: string[];
  created: number;
}

export const playlists = (): Promise<Playlist[]> => ask<Playlist[]>('playlist_all', []);
export const playlistCreate = (name: string, paths: string[] = []): Promise<Playlist> =>
  call('playlist_create', { name, paths });
export const playlistSet = (id: string, paths: string[]): Promise<void> =>
  call('playlist_set', { id, paths });
export const playlistRename = (id: string, name: string): Promise<void> =>
  call('playlist_rename', { id, name });
export const playlistDelete = (id: string): Promise<void> => call('playlist_delete', { id });

/** Make a playlist from an `.m3u`, and say how much of it could be found. */
export const playlistImport = (
  path: string,
): Promise<{ playlist: Playlist; missing: number; rematched: number }> =>
  call('playlist_import', { path });

/** Write a playlist as an `.m3u`. Resolves with how many tracks went in. */
export const playlistExport = (id: string, path: string): Promise<number> =>
  call('playlist_export', { id, path });
