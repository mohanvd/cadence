import * as React from 'react';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@/components/ui/context-menu';
import { revealFile } from '@/desktop';
import { count } from '@/lib/format';
import { UNKNOWN_ARTIST, type Song } from '@/lib/library';
import { useLibraryStore } from '@/store/libraryStore';
import { notify } from '@/store/noticeStore';
import { usePlaylistStore } from '@/store/playlistStore';
import { useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { showDialog } from './dialogs';

const pathsOf = (songs: readonly Song[]) => songs.map((song) => song.path);

export async function showInExplorer(path: string): Promise<void> {
  if (!(await revealFile(path))) notify('That file is no longer there');
}

/** The menu for one track, several, a record or a whole list. */
export function SongMenu({
  songs,
  onPlay,
  onRemove,
  places = true,
  children,
}: {
  songs: readonly Song[];
  onPlay: () => void;
  /** Take these out of the list they are in. */
  onRemove?: (() => void) | undefined;
  /** Offer the artist and the album. Not on the album's own page. */
  places?: boolean;
  /** Items of its own, for the thing this menu is about. */
  children?: React.ReactNode;
}) {
  const visit = useViewStore((state) => state.visit);
  const albums = useLibraryStore((state) => state.albums);
  const { playNext, append } = useSession.getState();
  const first = songs[0];
  if (!first) return null;

  const paths = pathsOf(songs);
  const album = places
    ? albums.find((entry) => entry.songs.some((song) => song.path === first.path))
    : undefined;

  return (
    <ContextMenuContent>
      <ContextMenuItem icon="play" shortcut="Enter" onSelect={onPlay}>
        Play
      </ContextMenuItem>
      <ContextMenuItem
        icon="listVideo"
        onSelect={() => {
          playNext(paths);
          notify(`${count(paths.length, 'track')} playing next`);
        }}
      >
        Play next
      </ContextMenuItem>
      <ContextMenuItem
        icon="queue"
        onSelect={() => {
          append(paths);
          notify(`${count(paths.length, 'track')} added to the queue`);
        }}
      >
        Add to queue
      </ContextMenuItem>
      <PlaylistSub paths={paths} />
      {children}
      {album && songs.length === 1 && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem icon="album" onSelect={() => visit('albums', album.id)}>
            Go to album
          </ContextMenuItem>
          {album.artist !== UNKNOWN_ARTIST && (
            <ContextMenuItem icon="artist" onSelect={() => visit('artists', album.artist)}>
              Go to artist
            </ContextMenuItem>
          )}
        </>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem icon="edit" onSelect={() => showDialog({ kind: 'details', songs })}>
        Edit details
      </ContextMenuItem>
      {songs.length === 1 && (
        <ContextMenuItem icon="reveal" onSelect={() => void showInExplorer(first.path)}>
          Show in Explorer
        </ContextMenuItem>
      )}
      {onRemove && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem icon="playlistRemove" shortcut="Del" onSelect={onRemove}>
            Remove from this list
          </ContextMenuItem>
        </>
      )}
    </ContextMenuContent>
  );
}

function PlaylistSub({ paths }: { paths: string[] }) {
  const lists = usePlaylistStore((state) => state.lists);
  const add = usePlaylistStore((state) => state.add);
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger icon="playlistAdd">Add to playlist</ContextMenuSubTrigger>
      <ContextMenuSubContent>
        <ContextMenuItem icon="add" onSelect={() => showDialog({ kind: 'new-playlist', paths })}>
          New playlist
        </ContextMenuItem>
        {lists.length > 0 && <ContextMenuSeparator />}
        {lists.map((list) => (
          <ContextMenuItem key={list.id} onSelect={() => void add(list.id, paths)}>
            {list.name}
          </ContextMenuItem>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
