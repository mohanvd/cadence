import * as React from 'react';
import { AlbumCard, CardGrid, CardRow, RecentCard, VideoCard } from '@/components/library/Cards';
import { showDialog } from '@/components/library/dialogs';
import { TrackList, type Column } from '@/components/library/TrackList';
import { Button } from '@/components/ui/button';
import { Scroller } from '@/components/ui/scroller';
import { pickFolder, pickMediaFile } from '@/desktop';
import { unfinished } from '@/lib/history';
import type { Song } from '@/lib/library';
import { useHistoryStore } from '@/store/historyStore';
import { useLibraryStore } from '@/store/libraryStore';
import { notify, reasonOf } from '@/store/noticeStore';
import { usePlaylistStore, usePlaylistTracks } from '@/store/playlistStore';
import { useSession } from '@/store/sessionStore';
import { useSettings } from '@/store/settingsStore';
import { usePage, useViewStore } from '@/store/viewStore';

/**
 * The library, plainly.
 *
 * It stands in until the frame and its screens are built, and is made of the
 * parts they will use.
 */
export function Library() {
  const { section, id } = usePage();
  return (
    <Scroller place={`${section}:${id ?? ''}`} className="px-7 pt-4 pb-24">
      {section === 'albums' ? (
        <Albums id={id} />
      ) : section === 'artists' ? (
        <Artist name={id} />
      ) : section === 'songs' ? (
        <Songs />
      ) : section === 'playlists' ? (
        <Playlists id={id} />
      ) : (
        <Home />
      )}
    </Scroller>
  );
}

function Home() {
  const { folders, videos, loaded } = useLibraryStore();
  const entries = useHistoryStore((state) => state.entries);
  const resumeAfter = useSettings((state) => state.resumeAfter);
  const going = React.useMemo(
    () => unfinished(entries, resumeAfter).filter((entry) => entry.kind === 'video'),
    [entries, resumeAfter],
  );
  const addFolder = async () => {
    const folder = await pickFolder();
    if (!folder) return;
    try {
      await useLibraryStore.getState().addFolder(folder);
    } catch (err) {
      notify(reasonOf(err));
    }
  };
  if (!loaded) return null;
  return (
    <>
      <div className="mb-6 flex items-center gap-2">
        {folders.length === 0 && <p className="mr-2 text-[13px] text-fg-muted">Add a folder and Cadence will keep it in order</p>}
        <Button onClick={() => void addFolder()}>Add a folder</Button>
        <Button
          variant="ghost"
          onClick={() => void pickMediaFile().then((path) => path && useSession.getState().openPath(path))}
        >
          Open a file
        </Button>
        <Button variant="ghost" onClick={() => showDialog({ kind: 'open-link' })}>
          Open a link
        </Button>
      </div>
      <CardRow title="Continue" items={going} shape="wide" keyOf={(entry) => entry.key}>
        {(entry) => <RecentCard entry={entry} />}
      </CardRow>
      <div className="mt-8">
        <CardGrid groups={[{ title: videos.length > 0 ? 'Films' : undefined, items: videos }]} shape="wide" keyOf={(video) => video.path}>
          {(video) => <VideoCard video={video} />}
        </CardGrid>
      </div>
    </>
  );
}

const play = (songs: readonly Song[], at: number, label: string) =>
  useSession.getState().playList(songs.map((song) => song.path), at, label);

function List({ title, songs, columns, onRemove, onMove }: {
  title: string;
  songs: readonly Song[];
  columns: readonly Column[];
  onRemove?: (rows: number[]) => void;
  onMove?: (from: number, to: number) => void;
}) {
  return (
    <>
      <h1 className="mb-4 text-[28px] font-semibold text-fg"><bdi>{title}</bdi></h1>
      <TrackList songs={songs} label={title} columns={columns} onPlay={(at) => play(songs, at, title)} onRemove={onRemove} onMove={onMove} />
    </>
  );
}

function Albums({ id }: { id: string | null }) {
  const albums = useLibraryStore((state) => state.albums);
  const album = albums.find((candidate) => candidate.id === id);
  if (album) return <List title={album.title} songs={album.songs} columns={['number']} />;
  return (
    <CardGrid groups={[{ items: albums }]} shape="square" keyOf={(item) => item.id}>
      {(item) => <AlbumCard album={item} />}
    </CardGrid>
  );
}

function Artist({ name }: { name: string | null }) {
  const artist = useLibraryStore((state) => state.artists.find((item) => item.name === name));
  return artist ? <List title={artist.name} songs={artist.songs} columns={['sleeve', 'album']} /> : <Albums id={null} />;
}

const Songs = () => <List title="Songs" songs={useLibraryStore((state) => state.songs)} columns={['sleeve', 'album', 'added']} />;

function Playlists({ id }: { id: string | null }) {
  const lists = usePlaylistStore((state) => state.lists);
  const { removeAt, move, importFile } = usePlaylistStore.getState();
  const list = lists.find((candidate) => candidate.id === id);
  const tracks = usePlaylistTracks(list);
  // A track whose file is missing is not drawn, so a row is not a position in the list.
  const place = (row: number) => tracks[row]!.at;
  if (list) {
    return (
      <List
        title={list.name}
        songs={tracks.map((track) => track.song)}
        columns={['sleeve', 'album']}
        onRemove={(rows) => void removeAt(list.id, rows.map(place))}
        onMove={(from, to) => void move(list.id, place(from), place(to))}
      />
    );
  }
  return (
    <>
      <div className="mb-4 flex gap-2">
        <Button onClick={() => showDialog({ kind: 'new-playlist', paths: [] })}>New playlist</Button>
        <Button variant="ghost" onClick={() => void importFile()}>Import</Button>
      </div>
      {lists.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => useViewStore.getState().visit('playlists', item.id)}
          className="flex h-11 w-full items-center justify-between rounded-[6px] px-3 text-left text-[14px] text-fg hover:bg-surface-2"
        >
          <bdi className="truncate">{item.name}</bdi>
          <span className="text-[12px] text-fg-subtle tabular-nums">{item.paths.length}</span>
        </button>
      ))}
    </>
  );
}
