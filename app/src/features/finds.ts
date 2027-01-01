import type { IconName } from '@/components/ui/icons';
import { showDialog } from '@/components/library/dialogs';
import { BINDINGS, hintOf } from '@/features/keyboard/useKeyboardShortcuts';
import { canMini, toggleMini } from '@/features/mini';
import { addFolder, openFile } from '@/features/pick';
import { toggleQueue } from '@/features/useMedia';
import { shortFolder } from '@/lib/identity';
import { lessonTitle } from '@/lib/kinds';
import type { Album, Artist, Song } from '@/lib/library';
import type { Section } from '@/lib/navigation';
import * as queue from '@/lib/queue';
import { indexOf, type Index, type Shelf as Found } from '@/lib/search';
import { titleOf, type Shelf, type Video } from '@/lib/videos';
import { useLibraryStore } from '@/store/libraryStore';
import { notify, reasonOf } from '@/store/noticeStore';
import { usePlayerStore } from '@/store/playerStore';
import { usePlaylistStore, type Playlist } from '@/store/playlistStore';
import { isMusic, useSession } from '@/store/sessionStore';
import { settings } from '@/store/settingsStore';
import { useViewStore } from '@/store/viewStore';

/** Anything that search can offer. */
export type Find = { key: string; index: Index } & (
  | { kind: 'film' | 'episode' | 'lesson'; video: Video; shelf: Shelf | null; number: number }
  | { kind: 'series' | 'course'; shelf: Shelf }
  | { kind: 'song'; song: Song; album: Album; at: number }
  | { kind: 'album'; album: Album }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'playlist'; list: Playlist }
  | { kind: 'link'; link: string }
  | { kind: 'command'; label: string; icon: IconName; hint?: string; run: () => void }
);

type Library = ReturnType<typeof useLibraryStore.getState>;

/* Three fields in every index: a name, where it belongs, and one more. See
   `searchAll` for why the number has to be the same. */

function filmsIn({ sorted }: Library): Find[] {
  const finds: Find[] = [];
  for (const shelf of sorted.series) {
    finds.push({ kind: 'series', key: `series:${shelf.id}`, shelf, index: indexOf(shelf.name, shelf.show, '') });
  }
  for (const video of sorted.films) {
    finds.push({
      kind: 'film', key: video.path, video, shelf: null, number: 0,
      index: indexOf(titleOf(video.file), video.file, ''),
    });
  }
  for (const shelf of sorted.series) {
    shelf.videos.forEach((video, at) =>
      finds.push({
        kind: 'episode', key: video.path, video, shelf, number: at + 1,
        index: indexOf(titleOf(video.file), shelf.name, ''),
      }),
    );
  }
  return finds;
}

function lessonsIn({ sorted }: Library): Find[] {
  const finds: Find[] = sorted.courses.map((shelf) => ({
    kind: 'course', key: `course:${shelf.id}`, shelf, index: indexOf(shelf.name, '', ''),
  }));
  for (const shelf of sorted.courses) {
    shelf.videos.forEach((video, at) =>
      finds.push({
        kind: 'lesson', key: video.path, video, shelf, number: at + 1,
        index: indexOf(lessonTitle(video.file), shelf.name, ''),
      }),
    );
  }
  return finds;
}

function musicIn({ albums, artists }: Library): Find[] {
  const finds: Find[] = [];
  for (const artist of artists) {
    finds.push({ kind: 'artist', key: `artist:${artist.name}`, artist, index: indexOf(artist.name, '', '') });
  }
  for (const album of albums) {
    finds.push({ kind: 'album', key: `album:${album.id}`, album, index: indexOf(album.title, album.artist, '') });
  }
  for (const album of albums) {
    album.songs.forEach((song, at) =>
      finds.push({
        kind: 'song', key: song.path, song, album, at,
        index: indexOf(song.title, song.artist, song.album),
      }),
    );
  }
  return finds;
}

/* Folding ten thousand names takes long enough to feel, so it is done once for
   each reading of the library and not each time search is opened. */
let read: { library: Library['songAt']; finds: Found<Find>[] } | null = null;

function libraryFinds(library: Library): Found<Find>[] {
  if (read?.library !== library.songAt) {
    read = {
      library: library.songAt,
      finds: [
        { title: 'Films and series', entries: filmsIn(library) },
        { title: 'Songs and albums', entries: musicIn(library) },
        { title: 'Lessons', entries: lessonsIn(library) },
      ],
    };
  }
  return read.finds;
}

const PLAY = BINDINGS.find((binding) => binding.id === 'play')!;

const PLACES: { section: Section; label: string; icon: IconName }[] = [
  { section: 'home', label: 'Home', icon: 'home' },
  { section: 'films', label: 'Films', icon: 'film' },
  { section: 'series', label: 'Series', icon: 'series' },
  { section: 'courses', label: 'Courses', icon: 'course' },
  { section: 'albums', label: 'Albums', icon: 'album' },
  { section: 'artists', label: 'Artists', icon: 'artist' },
  { section: 'songs', label: 'Songs', icon: 'music' },
  { section: 'playlists', label: 'Playlists', icon: 'playlist' },
];

/** What can be done now. A command that would do nothing is not offered. */
export function commands(): Find[] {
  const finds: Find[] = [];
  /** `words` are what else somebody might call it. */
  const offer = (label: string, icon: IconName, run: () => void, words = '', hint?: string) =>
    finds.push({ kind: 'command', key: `do:${label}`, label, icon, run, index: indexOf(label, words, ''), ...(hint && { hint }) });

  const library = useLibraryStore.getState();
  const session = useSession.getState();
  const { visit, setSettings, view } = useViewStore.getState();
  const { sorted, songs, folders } = library;

  if (session.source) {
    const { paused, togglePlay } = usePlayerStore.getState();
    offer(paused ? 'Play' : 'Pause', paused ? 'play' : 'pause', togglePlay, 'resume stop', hintOf(PLAY, settings().keys));
    if (queue.hasNext(session.queue)) offer('Next', 'next', session.next, 'skip');
    if (queue.hasPrevious(session.queue)) offer('Previous', 'previous', session.previous);
    if (isMusic(session.source)) {
      offer(session.queue.shuffle ? 'Turn shuffle off' : 'Shuffle', 'shuffle', session.toggleShuffle, 'random');
      offer('Show or hide the queue', 'queue', toggleQueue, 'up next');
    }
  }
  if (canMini()) offer('Mini player', 'miniPlayer', () => void toggleMini(), 'small window picture in picture pip', 'Ctrl M');
  offer('Open a file', 'film', () => void openFile(), 'play', 'Ctrl O');
  offer('Add a folder', 'folder', () => void addFolder(), 'watch library');
  if (folders.length > 0) {
    const look = () => void library.scan().catch((err: unknown) => notify(reasonOf(err)));
    offer('Look for changes', 'refresh', look, 'scan rescan refresh library folders');
  }
  offer('New playlist', 'add', () => showDialog({ kind: 'new-playlist', paths: [] }), 'create');
  offer(
    'Import a playlist',
    'download',
    () => {
      void usePlaylistStore.getState().importFile().then((made) => made && visit('playlists', made.id));
    },
    'm3u',
  );
  if (!view.settings) {
    offer('Settings', 'settings', () => setSettings(true), 'preferences options theme accent shortcuts about', 'Ctrl ,');
  }

  const filled: Partial<Record<Section, boolean>> = {
    home: true,
    films: sorted.films.length > 0,
    series: sorted.series.length > 0,
    courses: sorted.courses.length > 0,
    albums: songs.length > 0,
    artists: songs.length > 0,
    songs: songs.length > 0,
    playlists: songs.length > 0,
  };
  for (const { section, label, icon } of PLACES) {
    if (filled[section]) offer(`Go to ${label}`, icon, () => visit(section), label);
  }
  for (const folder of folders) {
    offer(`Go to ${shortFolder(folder)}`, 'folder', () => visit('folders', folder), folder);
  }
  return finds;
}

/** Everything there is to look in, in the order that settles a tie. */
export const everything = (library: Library, lists: readonly Playlist[]): Found<Find>[] => [
  ...libraryFinds(library),
  {
    title: 'Playlists',
    entries: lists.map((list) => ({
      kind: 'playlist' as const, key: `playlist:${list.id}`, list, index: indexOf(list.name, '', ''),
    })),
  },
  { title: 'Commands', entries: commands() },
];

/** Go to it, play it or do it. */
export function choose(find: Find): void {
  const { visit } = useViewStore.getState();
  const { openPath, openUrl, playList } = useSession.getState();
  switch (find.kind) {
    case 'film':
    case 'episode':
    case 'lesson':
      return openPath(find.video.path);
    case 'series':
      return visit('series', find.shelf.id);
    case 'course':
      return visit('courses', find.shelf.id);
    case 'song':
      // The rest of the album plays after it.
      return playList(find.album.songs.map((song) => song.path), find.at, find.album.title);
    case 'album':
      return visit('albums', find.album.id);
    case 'artist':
      return visit('artists', find.artist.name);
    case 'playlist':
      return visit('playlists', find.list.id);
    case 'link':
      return openUrl(find.link);
    case 'command':
      return find.run();
  }
}
