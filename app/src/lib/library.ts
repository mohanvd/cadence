import { folderOf, nameOf, pathKey } from './identity.ts';

/**
 * Turning a flat list of files into records, artists and folders.
 *
 * Pure, so it can be tested against the untidy libraries people really have.
 */

export interface Song {
  path: string;
  file: string;
  /** Never empty: the file's name when there is no tag. */
  title: string;
  artist: string | null;
  albumArtist: string | null;
  album: string | null;
  track: number | null;
  disc: number | null;
  year: number | null;
  genre: string | null;
  duration: number;
  /** Whether a sleeve is embedded in the file. */
  art: boolean;
  modified: number;
  size: number;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  year: number | null;
  songs: Song[];
  /** The track whose sleeve stands for the album. */
  cover: string;
  duration: number;
  /** When its newest file changed, for "recently added". */
  added: number;
}

export interface Artist {
  name: string;
  albums: Album[];
  songs: Song[];
}

/** A subfolder of a watched folder, as a list you can play. */
export interface FolderList {
  /** `folder:` and the folder's full path. */
  id: string;
  name: string;
  /** The watched folder it sits under. */
  under: string;
  songs: Song[];
  duration: number;
  cover: string;
}

export const UNKNOWN_ARTIST = 'Unknown artist';
export const UNKNOWN_ALBUM = 'Unknown album';
export const VARIOUS = 'Various artists';

/* One collator for every comparison. Building one is what makes
   `localeCompare` slow, and it builds one each time it is called. Numeric, so
   track 10 follows track 9. */
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Compare names, with the absent ones last. */
export function byName(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return collator.compare(a, b);
}

/** "Auva feat. Someone" is a track by Auva. */
const primary = (artist: string): string =>
  artist.split(/\s+[([]?(?:feat|ft|featuring)\b\.?/i)[0]!.trim() || artist;

/** `Album/CD1` and `Album/Disc 2` are both the album. */
const DISC_FOLDER = /^(?:cd|dis[ck])[\s_-]*\d+$/i;

function recordFolder(path: string): string {
  const folder = folderOf(path);
  return DISC_FOLDER.test(nameOf(folder)) ? folderOf(folder) : folder;
}

/** Who most of these are by, or nobody in particular. */
function mainArtist(songs: readonly Song[]): string {
  const counts = new Map<string, { name: string; count: number }>();
  for (const song of songs) {
    const name = song.artist ? primary(song.artist) : UNKNOWN_ARTIST;
    const key = name.toLowerCase();
    const held = counts.get(key);
    if (held) held.count += 1;
    else counts.set(key, { name, count: 1 });
  }
  const [top] = [...counts.values()].sort((a, b) => b.count - a.count);
  if (!top) return UNKNOWN_ARTIST;
  return counts.size === 1 || top.count > songs.length / 2 ? top.name : VARIOUS;
}

const byTrack = (a: Song, b: Song): number =>
  (a.disc ?? 1) - (b.disc ?? 1) ||
  (a.track ?? Infinity) - (b.track ?? Infinity) ||
  collator.compare(a.file, b.file) ||
  0;

/**
 * Group tracks into albums.
 *
 * Tags decide where they are good enough to. Where they are not, the folder
 * does, because whoever put the files there had an opinion:
 *
 *   - An album with no album artist and a different artist on every track is
 *     one compilation, not eighteen albums, as long as it is in one folder.
 *   - Tracks with no album at all are the record their folder is, unless they
 *     are lying loose in a watched folder.
 */
export function albumsOf(songs: readonly Song[], roots: readonly string[] = []): Album[] {
  const loose = new Set(roots.map((root) => pathKey(root.replace(/[\\/]+$/, ''))));

  /* First by what can be known from one track alone. */
  const drafts = new Map<string, { title: string; artist: string | null; songs: Song[] }>();
  for (const song of songs) {
    const folder = recordFolder(song.path);
    const inside = folder !== '' && !loose.has(pathKey(folder));
    let key: string;
    let title: string;
    if (song.album && song.albumArtist) {
      title = song.album;
      key = `tag\0${title}\0${song.albumArtist}`;
    } else if (song.album) {
      title = song.album;
      key = inside
        ? `in\0${title}\0${folder}`
        : `tag\0${title}\0${song.artist ? primary(song.artist) : ''}`;
    } else if (inside) {
      title = nameOf(folder);
      key = `folder\0${folder}`;
    } else {
      title = UNKNOWN_ALBUM;
      key = `loose\0${song.artist ?? ''}`;
    }
    key = key.toLowerCase();
    const draft = drafts.get(key);
    if (draft) draft.songs.push(song);
    else drafts.set(key, { title, artist: song.albumArtist && song.album ? song.albumArtist : null, songs: [song] });
  }

  /* Then by title and artist, which puts the halves of a record split across
     two folders, or half tagged with an album artist, back together. */
  const albums = new Map<string, Album>();
  for (const [key, draft] of drafts) {
    const artist = draft.artist ?? mainArtist(draft.songs);
    /* Two compilations of one name in two folders are two compilations, and
       so are two folders of untagged files that happen to share a name. */
    const apart = (artist === VARIOUS && draft.artist === null) || key.startsWith('folder');
    const id = apart ? key : `${draft.title}\0${artist}`.toLowerCase();
    const album = albums.get(id);
    if (album) album.songs.push(...draft.songs);
    else {
      albums.set(id, {
        id,
        title: draft.title,
        artist,
        year: null,
        songs: draft.songs,
        cover: '',
        duration: 0,
        added: 0,
      });
    }
  }

  for (const album of albums.values()) {
    album.songs.sort(byTrack);
    album.cover = (album.songs.find((song) => song.art) ?? album.songs[0]!).path;
    for (const song of album.songs) {
      album.duration += song.duration;
      album.added = Math.max(album.added, song.modified);
      // The earliest any track claims: one tagged with the reissue should not
      // date the record to the reissue.
      if (song.year !== null) album.year = Math.min(album.year ?? Infinity, song.year);
    }
  }

  return sortAlbums([...albums.values()], 'artist');
}

export function artistsOf(albums: readonly Album[]): Artist[] {
  const artists = new Map<string, Artist>();
  for (const album of albums) {
    const key = album.artist.toLowerCase();
    let artist = artists.get(key);
    if (!artist) artists.set(key, (artist = { name: album.artist, albums: [], songs: [] }));
    artist.albums.push(album);
  }
  for (const artist of artists.values()) {
    // Newest first, which is how anybody looks for a record they half
    // remember. Undated ones last.
    artist.albums = sortAlbums(artist.albums, 'year');
    artist.songs = artist.albums.flatMap((album) => album.songs);
  }
  return [...artists.values()].sort((a, b) => byName(a.name, b.name));
}

/**
 * The folders directly under each watched folder, as lists.
 *
 * The immediate subfolder and not the deepest: `Music/Rock/Album/01.flac` was
 * filed under Rock, and a list per album would be the album list again. Tracks
 * loose in the watched folder belong to none of them.
 */
export function foldersOf(songs: readonly Song[], watched: readonly string[]): FolderList[] {
  const roots = watched
    .map((root) => root.replace(/[\\/]+$/, ''))
    .map((root) => ({ root, key: `${pathKey(root)}\\` }))
    // Deepest first, so a watched folder inside another claims its own.
    .sort((a, b) => b.key.length - a.key.length);

  const lists = new Map<string, FolderList>();
  for (const song of songs) {
    const folder = folderOf(song.path);
    const key = `${pathKey(folder)}\\`;
    const home = roots.find((root) => key.startsWith(root.key));
    if (!home || key === home.key) continue;

    const name = folder.slice(home.key.length).split(/[\\/]/)[0]!;
    const id = `folder:${home.root}\\${name}`;
    let list = lists.get(id.toLowerCase());
    if (!list) {
      list = { id, name, under: home.root, songs: [], duration: 0, cover: '' };
      lists.set(id.toLowerCase(), list);
    }
    list.songs.push(song);
    list.duration += song.duration;
  }
  for (const list of lists.values()) {
    list.cover = (list.songs.find((song) => song.art) ?? list.songs[0]!).path;
  }
  return [...lists.values()].sort((a, b) => byName(a.name, b.name));
}

/* ── Orders ── */

export type SongOrder = 'title' | 'artist' | 'album' | 'added' | 'duration';
export type AlbumOrder = 'artist' | 'title' | 'year' | 'added';

const SONG_ORDERS: Record<SongOrder, (a: Song, b: Song) => number> = {
  title: (a, b) => byName(a.title, b.title),
  artist: (a, b) => byName(a.artist, b.artist) || byName(a.album, b.album) || byTrack(a, b),
  album: (a, b) => byName(a.album, b.album) || byTrack(a, b),
  added: (a, b) => b.modified - a.modified,
  duration: (a, b) => b.duration - a.duration,
};

const ALBUM_ORDERS: Record<AlbumOrder, (a: Album, b: Album) => number> = {
  artist: (a, b) => byName(a.artist, b.artist) || (a.year ?? 9999) - (b.year ?? 9999) || byName(a.title, b.title),
  title: (a, b) => byName(a.title, b.title),
  year: (a, b) => (b.year ?? -1) - (a.year ?? -1) || byName(a.title, b.title),
  added: (a, b) => b.added - a.added,
};

/** Sorted copies: the originals belong to the store. */
export const sortSongs = (songs: readonly Song[], order: SongOrder, reverse = false): Song[] => {
  const sorted = [...songs].sort(SONG_ORDERS[order]);
  return reverse ? sorted.reverse() : sorted;
};
export const sortAlbums = (albums: readonly Album[], order: AlbumOrder): Album[] =>
  [...albums].sort(ALBUM_ORDERS[order]);

export const totalOf = (songs: readonly Song[]): number =>
  songs.reduce((total, song) => total + song.duration, 0);
