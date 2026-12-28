import { test } from 'node:test';
import assert from 'node:assert/strict';
import { albumsOf, artistsOf, foldersOf, sortAlbums, sortSongs, VARIOUS, type Song } from './library.ts';
import { fileKey, folderOf, nameOf, stemOf } from './identity.ts';
import { fold, indexOf, search } from './search.ts';

const song = (path: string, patch: Partial<Song> = {}): Song => ({
  path,
  file: nameOf(path),
  title: stemOf(path),
  artist: null,
  albumArtist: null,
  album: null,
  track: null,
  disc: null,
  year: null,
  genre: null,
  duration: 60,
  art: false,
  modified: 0,
  size: 1,
  ...patch,
});
const ROOT = 'D:\\Music';
const names = (songs: readonly Song[]) =>
  albumsOf(songs, [ROOT]).map((album) => `${album.title} / ${album.artist} / ${album.songs.length}`);

test('a compilation in one folder is one album', () => {
  const songs = ['A', 'B', 'C'].map((artist, at) =>
    song(`${ROOT}\\Hits 98\\0${at}.mp3`, { album: 'Hits 98', artist }),
  );
  assert.deepEqual(names(songs), [`Hits 98 / ${VARIOUS} / 3`]);
});

test('a guest does not make a record a compilation', () => {
  assert.deepEqual(
    names([
      song(`${ROOT}\\X\\1.mp3`, { album: 'X', artist: 'Auva' }),
      song(`${ROOT}\\X\\2.mp3`, { album: 'X', artist: 'Auva feat. Someone' }),
      song(`${ROOT}\\X\\3.mp3`, { album: 'X', artist: 'Auva (ft. Other)' }),
    ]),
    ['X / Auva / 3'],
  );
});

test('two greatest hits are two albums', () => {
  assert.equal(
    names([
      song(`${ROOT}\\Q\\1.mp3`, { album: 'Greatest Hits', artist: 'Queen' }),
      song(`${ROOT}\\A\\1.mp3`, { album: 'Greatest Hits', artist: 'ABBA' }),
    ]).length,
    2,
  );
});

test('discs in their own folders are one record, in order', () => {
  const [album, ...rest] = albumsOf(
    [
      song(`${ROOT}\\Wall\\CD2\\01.flac`, { album: 'Wall', artist: 'PF', disc: 2, track: 1 }),
      song(`${ROOT}\\Wall\\CD1\\02.flac`, { album: 'Wall', artist: 'PF', disc: 1, track: 2 }),
      song(`${ROOT}\\Wall\\CD1\\01.flac`, { album: 'Wall', artist: 'PF', disc: 1, track: 1 }),
    ],
    [ROOT],
  );
  assert.equal(rest.length, 0);
  assert.deepEqual(album!.songs.map((s) => [s.disc, s.track]), [[1, 1], [1, 2], [2, 1]]);
});

test('untagged tracks are the record their folder is, unless they are loose', () => {
  assert.deepEqual(
    names([
      song(`${ROOT}\\Demo tape\\a.mp3`),
      song(`${ROOT}\\Demo tape\\b.mp3`),
      song(`${ROOT}\\Live\\a.mp3`),
      song(`${ROOT}\\stray.mp3`),
    ]),
    ['Demo tape / Unknown artist / 2', 'Live / Unknown artist / 1', 'Unknown album / Unknown artist / 1'],
  );
});

test('half a record tagged with an album artist still joins the other half', () => {
  assert.deepEqual(
    names([
      song(`${ROOT}\\X\\1.mp3`, { album: 'X', artist: 'Auva', albumArtist: 'Auva' }),
      song(`${ROOT}\\X\\2.mp3`, { album: 'X', artist: 'Auva' }),
    ]),
    ['X / Auva / 2'],
  );
});

test('albums are dated by the earliest track and artists list newest first', () => {
  const albums = albumsOf([
    song('D:\\a\\1.mp3', { album: 'Old', artist: 'Z', year: 1990 }),
    song('D:\\a\\2.mp3', { album: 'Old', artist: 'Z', year: 2011 }),
    song('D:\\b\\1.mp3', { album: 'New', artist: 'Z', year: 2020 }),
    song('D:\\c\\1.mp3', { album: 'Undated', artist: 'Z' }),
  ]);
  assert.equal(albums.find((a) => a.title === 'Old')!.year, 1990);
  assert.deepEqual(artistsOf(albums)[0]!.albums.map((a) => a.title), ['New', 'Old', 'Undated']);
});

test('folders are the ones directly under the nearest watched folder', () => {
  const lists = foldersOf(
    [
      song('d:\\music\\Rock\\Album\\1.mp3'),
      song('D:\\Music\\rock\\2.mp3'),
      song('D:\\Music\\loose.mp3'),
      song('D:\\Music\\Jazz\\Trio\\3.mp3'),
      song('D:\\Musical\\Other\\4.mp3'),
    ],
    ['D:\\Music\\', 'D:\\Music\\Jazz'],
  );
  assert.deepEqual(lists.map((l) => [l.name, l.songs.length]), [['Rock', 2], ['Trio', 1]]);
});

test('sorting reads numbers as numbers and leaves the original alone', () => {
  const songs = ['Track 10', 'Track 9', 'track 1'].map((title) => song(`${title}.mp3`, { title }));
  assert.deepEqual(sortSongs(songs, 'title').map((s) => s.title), ['track 1', 'Track 9', 'Track 10']);
  assert.equal(songs[0]!.title, 'Track 10');
  assert.deepEqual(sortAlbums([], 'added'), []);
});

test('a big library groups quickly', () => {
  const songs = Array.from({ length: 20000 }, (_, i) =>
    song(`${ROOT}\\Artist ${i % 400}\\Album ${i % 1600}\\${i}.flac`, {
      album: `Album ${i % 1600}`,
      artist: `Artist ${i % 400}`,
      track: i % 12,
    }),
  );
  const started = performance.now();
  assert.equal(artistsOf(albumsOf(songs, [ROOT])).length, 400);
  assert.ok(performance.now() - started < 1500);
});

test('files are the same file by path, not by name', () => {
  const a = { kind: 'path', name: 'Episode 1.mkv', path: 'D:\\A\\Episode 1.mkv' };
  assert.notEqual(fileKey(a), fileKey({ ...a, path: 'D:\\B\\Episode 1.mkv' }));
  assert.equal(fileKey(a), fileKey({ ...a, path: 'd:/a/episode 1.MKV' }));
  assert.notEqual(
    fileKey({ ...a, path: 'D:\\فيلم.mkv' }),
    fileKey({ ...a, path: 'D:\\كتاب.mkv' }),
  );
  assert.equal(folderOf('C:\\x\\y.mp4'), 'C:\\x');
  assert.equal(stemOf('C:\\x\\.hidden'), '.hidden');
});

test('folding forgives accents, apostrophes and Arabic spellings', () => {
  assert.equal(fold('Björk'), 'bjork');
  assert.equal(fold("Don't  Stop!"), 'dont stop');
  assert.equal(fold('أَحمد'), fold('احمد'));
  assert.equal(fold('مدرسة'), fold('مدرسه'));
  assert.equal(fold('على'), fold('علي'));
  assert.equal(fold('٢٠٢٤'), '2024');
  assert.equal(fold('AC/DC'), 'ac dc');
});

test('search ranks names over albums and needs every word', () => {
  const rows = [
    ['Other', 'Someone', 'Light Years'],
    ['Delighted', 'Someone', ''],
    ['Light', 'Auva', 'First'],
    ['First Light', 'Auva', 'First'],
  ];
  const find = (query: string) => search(rows, (r) => indexOf(...r), query).map((r) => r[0]);
  assert.deepEqual(find('light'), ['Light', 'First Light', 'Delighted', 'Other']);
  assert.deepEqual(find('auva light'), ['Light', 'First Light']);
  assert.deepEqual(find('auva missing'), []);
  assert.deepEqual(find('  '), []);
});
