import * as React from 'react';
import { Artwork } from '@/components/library/Artwork';
import { AlbumCard, CardGrid, ArtistCard } from '@/components/library/Cards';
import { showDialog } from '@/components/library/dialogs';
import { PlayAll } from '@/components/library/PlayAll';
import { SongMenu } from '@/components/library/SongMenu';
import { TrackList, type Column } from '@/components/library/TrackList';
import { Segmented } from '@/components/settings/controls';
import { Button } from '@/components/ui/button';
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu';
import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import { musicFormat, type SongFormat } from '@/desktop';
import { count, formatLength } from '@/lib/format';
import {
  sortAlbums,
  sortSongs,
  totalOf,
  type Album,
  type AlbumOrder,
  type Song,
  type SongOrder,
} from '@/lib/library';
import { listOf } from '@/lib/navigation';
import { useLibraryStore } from '@/store/libraryStore';
import { usePlaylistStore, usePlaylistTracks, type Playlist } from '@/store/playlistStore';
import { useSession } from '@/store/sessionStore';
import { readSaved, save } from '@/store/storage';
import { useViewStore } from '@/store/viewStore';
import { Nothing } from './Nothing';
import { PageHead } from './PageHead';

const pathsOf = (songs: readonly Song[]) => songs.map((song) => song.path);
const play = (songs: readonly Song[], at: number, label: string, list: string) =>
  useSession.getState().playList(pathsOf(songs), at, label, list);

/* ── The lists, and the way between them ── */

const TABS = [
  { value: 'albums', label: 'Albums' },
  { value: 'artists', label: 'Artists' },
  { value: 'songs', label: 'Songs' },
  { value: 'playlists', label: 'Playlists' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function MusicHead({ tab, children }: { tab: Tab; children?: React.ReactNode }) {
  const { albums, songs } = useLibraryStore();
  return (
    <>
      <PageHead title="Music" facts={[count(albums.length, 'album'), count(songs.length, 'song')]} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Music by"
          value={tab as Tab}
          onChange={(next) => useViewStore.getState().visit(next)}
          options={TABS}
        />
        {children}
      </div>
    </>
  );
}

const ALBUM_ORDER = 'cadence-albums-order';
const ALBUM_ORDERS: { value: AlbumOrder; label: string }[] = [
  { value: 'artist', label: 'Artist' },
  { value: 'title', label: 'Name' },
  { value: 'year', label: 'Year' },
  { value: 'added', label: 'Newest' },
];

export function Albums({ id }: { id: string | null }) {
  const albums = useLibraryStore((state) => state.albums);
  const [order, setOrder] = React.useState<AlbumOrder>(
    () => ALBUM_ORDERS.find(({ value }) => value === readSaved(ALBUM_ORDER))?.value ?? 'artist',
  );
  const groups = React.useMemo(() => [{ items: sortAlbums(albums, order) }], [albums, order]);
  const album = albums.find((candidate) => candidate.id === id);
  if (album) return <OneAlbum album={album} />;
  return (
    <>
      <MusicHead tab="albums">
        <Segmented
          label="Order"
          value={order}
          onChange={(next) => {
            setOrder(next);
            save(ALBUM_ORDER, next);
          }}
          options={ALBUM_ORDERS}
        />
      </MusicHead>
      {albums.length === 0 && <NoMusic />}
      <CardGrid groups={groups} shape="square" keyOf={(item) => item.id}>
        {(item) => <AlbumCard album={item} under={item.artist} />}
      </CardGrid>
    </>
  );
}

export function Artists({ name }: { name: string | null }) {
  const artists = useLibraryStore((state) => state.artists);
  const groups = React.useMemo(() => [{ items: artists }], [artists]);
  const artist = artists.find((candidate) => candidate.name === name);
  if (!artist) {
    return (
      <>
        <MusicHead tab="artists" />
        {artists.length === 0 && <NoMusic />}
        <CardGrid groups={groups} shape="square" keyOf={(item) => item.name}>
          {(item) => <ArtistCard artist={item} />}
        </CardGrid>
      </>
    );
  }
  return (
    <>
      <PageHead
        title={artist.name}
        facts={[
          count(artist.albums.length, 'album'),
          count(artist.songs.length, 'song'),
          formatLength(totalOf(artist.songs)),
        ]}
      >
        <PlayAll songs={artist.songs} label={artist.name} list={listOf('artists', artist.name)} />
      </PageHead>
      <div className="mb-6">
        <CardGrid groups={[{ items: artist.albums }]} shape="square" keyOf={(item) => item.id}>
          {(item) => <AlbumCard album={item} under={item.year} />}
        </CardGrid>
      </div>
      <List songs={artist.songs} label={artist.name} list={listOf('artists', artist.name)} columns={['sleeve', 'album', 'plays']} artist={artist.name} />
    </>
  );
}

const SONG_ORDER = 'cadence-songs-order';
const SONG_ORDERS: SongOrder[] = ['title', 'artist', 'album', 'added', 'duration'];

export function Songs() {
  const songs = useLibraryStore((state) => state.songs);
  const [{ order, reverse }, setSort] = React.useState(() => {
    const saved = readSaved(SONG_ORDER) as { order?: SongOrder; reverse?: boolean } | null;
    return {
      order: SONG_ORDERS.find((known) => known === saved?.order) ?? ('title' as SongOrder),
      reverse: saved?.reverse === true,
    };
  });
  const sorted = React.useMemo(() => sortSongs(songs, order, reverse), [songs, order, reverse]);
  const onSort = (next: SongOrder) => {
    const sort = { order: next, reverse: next === order && !reverse };
    setSort(sort);
    save(SONG_ORDER, sort);
  };
  return (
    <>
      <MusicHead tab="songs">
        <PlayAll songs={sorted} label="Songs" list={listOf('songs')} />
      </MusicHead>
      {songs.length === 0 && <NoMusic />}
      <List
        songs={sorted}
        label="Songs"
        list={listOf('songs')}
        columns={['sleeve', 'album', 'added', 'plays']}
        sort={{ order, reverse, onSort }}
      />
    </>
  );
}

const List = ({ songs, label, list, ...rest }: {
  songs: readonly Song[];
  label: string;
  list: string;
  columns: readonly Column[];
} & Partial<React.ComponentProps<typeof TrackList>>) => (
  <TrackList songs={songs} label={label} onPlay={(at) => play(songs, at, label, list)} {...rest} />
);

const NoMusic = () => (
  <Nothing
    icon="music"
    title="No music yet"
    text="Add the folder your songs are in. They are sorted into albums and artists by what each file says it is."
  />
);

/* ── One album ── */

/** "FLAC 24-bit 96 kHz". Nothing where the songs are not all alike. */
function useFormatOf(songs: readonly Song[]): string {
  const [format, setFormat] = React.useState<SongFormat | null>(null);
  React.useEffect(() => {
    let live = true;
    setFormat(null);
    void musicFormat(pathsOf(songs)).then((found) => live && setFormat(found));
    return () => {
      live = false;
    };
  }, [songs]);
  if (!format) return '';
  const { name, bits, rate } = format;
  return [name, bits && `${bits}-bit`, rate && `${rate / 1000} kHz`].filter(Boolean).join(' ');
}

function OneAlbum({ album }: { album: Album }) {
  const { songs, title } = album;
  const format = useFormatOf(songs);
  const cover = songs.find((song) => song.path === album.cover);
  const discs = new Set(songs.map((song) => song.disc ?? 1)).size > 1;
  const list = listOf('albums', album.id);
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <header className="mb-6 flex flex-wrap items-end gap-7 pt-2">
            <Artwork
              path={album.cover}
              version={cover?.modified}
              width={448}
              className="size-56 rounded-[6px] max-[899px]:size-40"
            />
            <div className="min-w-0 flex-[1_1_280px]">
              <h1 className="font-display text-[48px] leading-[1.15] font-semibold tracking-[-0.01em] text-balance text-fg max-[1179px]:text-[36px]">
                <bdi>{title}</bdi>
              </h1>
              <p className="mt-2 text-[15px] text-fg">
                <button
                  type="button"
                  className="rounded-[4px] hover:underline"
                  onClick={() => useViewStore.getState().visit('artists', album.artist)}
                >
                  <bdi>{album.artist}</bdi>
                </button>
                {album.year !== null && `, ${album.year}`}
              </p>
              <p className="mt-1 text-fg-muted tabular-nums">
                {count(songs.length, 'song')}, {formatLength(album.duration)}
                {format && `. ${format}`}
              </p>
              <div className="mt-5">
                <PlayAll songs={songs} label={title} list={list} large />
              </div>
            </div>
          </header>
        </ContextMenuTrigger>
        <SongMenu songs={songs} onPlay={() => play(songs, 0, title, list)} places={false} />
      </ContextMenu>
      <List songs={songs} label={title} list={list} columns={['number', 'plays']} artist={album.artist} discs={discs} live />
    </>
  );
}

/* ── Playlists ── */

export function Playlists({ id }: { id: string | null }) {
  const lists = usePlaylistStore((state) => state.lists);
  const list = lists.find((candidate) => candidate.id === id);
  if (list) return <OnePlaylist list={list} />;
  const { visit } = useViewStore.getState();
  const importFile = async () => {
    const made = await usePlaylistStore.getState().importFile();
    if (made) visit('playlists', made.id);
  };
  return (
    <>
      <MusicHead tab="playlists">
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => void importFile()}>Import</Button>
          <Button variant="accent" onClick={() => showDialog({ kind: 'new-playlist', paths: [] })}>
            New playlist
          </Button>
        </div>
      </MusicHead>
      {lists.length === 0 && (
        <Nothing
          icon="playlist"
          title="No playlists yet"
          text="Put songs together in any order, or import an .m3u from a phone or another player."
        >
          <Button variant="secondary" onClick={() => showDialog({ kind: 'new-playlist', paths: [] })}>
            New playlist
          </Button>
        </Nothing>
      )}
      <ul className="-mx-2">
        {lists.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => visit('playlists', item.id)}
              className="flex h-11 w-full items-center gap-3 rounded-[6px] px-2 text-left text-[14px] text-fg outline-offset-[-2px] transition-colors duration-[120ms] hover:bg-hover"
            >
              <Icon name="playlist" size={18} className="text-fg-subtle" />
              <bdi className="min-w-0 flex-1 truncate">{item.name}</bdi>
              <span className="text-[13px] text-fg-muted tabular-nums">{count(item.paths.length, 'song')}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function OnePlaylist({ list }: { list: Playlist }) {
  const { removeAt, move, exportFile } = usePlaylistStore.getState();
  const tracks = usePlaylistTracks(list);
  const songs = React.useMemo(() => tracks.map((track) => track.song), [tracks]);
  // A track whose file is missing is not drawn, so a row is not a position in the list.
  const place = (row: number) => tracks[row]!.at;
  const lost = list.paths.length - tracks.length;
  return (
    <>
      <PageHead
        title={list.name}
        facts={[
          count(songs.length, 'song'),
          formatLength(totalOf(songs)),
          lost > 0 ? `${lost} not in the library` : '',
        ]}
      >
        <Hit label="Rename" icon="edit" onClick={() => showDialog({ kind: 'rename-playlist', list })} />
        <Hit label="Export" icon="export" onClick={() => void exportFile(list)} />
        <Hit label="Delete" icon="remove" onClick={() => showDialog({ kind: 'delete-playlist', list })} />
        <PlayAll songs={songs} label={list.name} list={listOf('playlists', list.id)} />
      </PageHead>
      {songs.length === 0 ? (
        <p className="text-fg-muted">Add songs from their menu, under Add to playlist</p>
      ) : (
        <List
          songs={songs}
          label={list.name}
          list={listOf('playlists', list.id)}
          columns={['sleeve', 'album', 'plays']}
          onRemove={(rows) => void removeAt(list.id, rows.map(place))}
          onMove={(from, to) => void move(list.id, place(from), place(to))}
        />
      )}
    </>
  );
}
