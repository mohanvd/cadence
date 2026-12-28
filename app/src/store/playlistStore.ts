import * as React from 'react';
import { create } from 'zustand';
import {
  pickPlaylist,
  pickPlaylistTarget,
  playlistCreate,
  playlistDelete,
  playlistExport,
  playlistImport,
  playlistRename,
  playlistSet,
  playlists,
  type Playlist,
} from '@/desktop';
import { pathKey } from '@/lib/identity';
import type { Song } from '@/lib/library';
import { count } from '@/lib/format';
import { notify, reasonOf } from './noticeStore';
import { useLibraryStore } from './libraryStore';

export type { Playlist };

interface PlaylistState {
  lists: Playlist[];
  load: () => Promise<void>;
  /** Null when it could not be made, and the reason has been shown. */
  create: (name: string, paths?: string[]) => Promise<Playlist | null>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Put tracks at the end, leaving out any the list already holds. */
  add: (id: string, paths: string[]) => Promise<void>;
  removeAt: (id: string, positions: readonly number[]) => Promise<void>;
  /** Move one entry to another position. */
  move: (id: string, from: number, to: number) => Promise<void>;
  importFile: () => Promise<Playlist | null>;
  exportFile: (list: Playlist) => Promise<void>;
}

export const usePlaylistStore = create<PlaylistState>((set, get) => {
  const load = async () => set({ lists: await playlists() });

  /* The shell says no when a list could not be written to disk. Every change
     goes through here so none of them can fail without a word. */
  const changing = async <T>(change: () => Promise<T>): Promise<T | null> => {
    try {
      return await change();
    } catch (err) {
      notify(reasonOf(err));
      return null;
    } finally {
      await load();
    }
  };

  const listOf = (id: string) => get().lists.find((list) => list.id === id);

  /** Shown at once and written after, so a row does not lag behind the hand moving it. */
  const setPaths = async (id: string, paths: string[]) => {
    set({ lists: get().lists.map((list) => (list.id === id ? { ...list, paths } : list)) });
    await changing(() => playlistSet(id, paths));
  };

  return {
    lists: [],
    load,

    create: async (name, paths = []) => {
      const trimmed = name.trim();
      return trimmed ? changing(() => playlistCreate(trimmed, paths)) : null;
    },

    rename: async (id, name) => {
      const trimmed = name.trim();
      if (trimmed && trimmed !== listOf(id)?.name) {
        await changing(() => playlistRename(id, trimmed));
      }
    },

    remove: async (id) => void (await changing(() => playlistDelete(id))),

    add: async (id, paths) => {
      const list = listOf(id);
      if (!list) return;
      const held = new Set(list.paths.map(pathKey));
      const fresh = paths.filter((path) => !held.has(pathKey(path)));
      if (fresh.length === 0) {
        notify(`Already in ${list.name}`);
        return;
      }
      await setPaths(id, [...list.paths, ...fresh]);
      notify(`${count(fresh.length, 'track')} added to ${list.name}`);
    },

    removeAt: async (id, positions) => {
      const list = listOf(id);
      if (!list) return;
      const gone = new Set(positions);
      await setPaths(id, list.paths.filter((_, at) => !gone.has(at)));
    },

    move: async (id, from, to) => {
      const list = listOf(id);
      if (!list || from === to || to < 0 || to >= list.paths.length) return;
      const paths = [...list.paths];
      const [moved] = paths.splice(from, 1);
      if (moved === undefined) return;
      paths.splice(to, 0, moved);
      await setPaths(id, paths);
    },

    importFile: async () => {
      const file = await pickPlaylist();
      if (!file) return null;
      const result = await changing(() => playlistImport(file));
      if (!result) return null;
      const { playlist, missing, rematched } = result;
      /* A list made on another machine names files under a folder that does not
         exist here, so much of it may have been matched by name. Saying so is
         what explains the one track that is the wrong recording. */
      const said = [`${count(playlist.paths.length, 'track')} in ${playlist.name}`];
      if (rematched > 0) said.push(`${rematched} found by name`);
      if (missing > 0) said.push(`${missing} not on this computer`);
      notify(said.join(', '));
      return playlist;
    },

    exportFile: async (list) => {
      const file = await pickPlaylistTarget(list.name);
      if (!file) return;
      const written = await changing(() => playlistExport(list.id, file));
      if (written !== null) notify(`${count(written, 'track')} saved`);
    },
  };
});

export interface Track {
  song: Song;
  /** Where it is in the playlist, which is not its row when others are missing. */
  at: number;
}

/** A playlist's tracks that can be found, each with its real position. */
export function tracksOf(list: Playlist, library: ReadonlyMap<string, Song>): Track[] {
  return list.paths.flatMap((path, at) => {
    const song = library.get(pathKey(path));
    return song ? [{ song, at }] : [];
  });
}

export const usePlaylistTracks = (list: Playlist | undefined): Track[] => {
  const library = useLibraryStore((state) => state.songAt);
  return React.useMemo(() => (list ? tracksOf(list, library) : []), [list, library]);
};
