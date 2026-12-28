import { AlbumCard, CardGrid } from '@/components/library/Cards';
import { showDialog } from '@/components/library/dialogs';
import { TrackList, type Column } from '@/components/library/TrackList';
import { Button } from '@/components/ui/button';
import { Scroller } from '@/components/ui/scroller';
import type { Song } from '@/lib/library';
import { useLibraryStore } from '@/store/libraryStore';
import { usePlaylistStore, usePlaylistTracks } from '@/store/playlistStore';
import { useSession } from '@/store/sessionStore';
import { usePage, useViewStore } from '@/store/viewStore';
import { Films, Shelves } from './Films';
import { Folder } from './Folder';
import { Home } from './Home';

/** The page that is open. */
export function Library() {
  const { section, id } = usePage();
  return (
    <Scroller place={`${section}:${id ?? ''}`} className="px-7 pt-1 pb-5">
      {section === 'albums' ? (
        <Albums id={id} />
      ) : section === 'artists' ? (
        <Artist name={id} />
      ) : section === 'songs' ? (
        <Songs />
      ) : section === 'playlists' ? (
        <Playlists id={id} />
      ) : section === 'films' ? (
        <Films />
      ) : section === 'series' || section === 'courses' ? (
        <Shelves section={section} id={id} />
      ) : section === 'folders' && id ? (
        <Folder folder={id} />
      ) : (
        <Home />
      )}
    </Scroller>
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
      {(item) => <AlbumCard album={item} under={item.artist} />}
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
