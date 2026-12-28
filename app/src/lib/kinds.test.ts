import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from './history.ts';
import { addedThisWeek, goingOn } from './home.ts';
import { episodeName, episodeOf, finder, lessonTitle, sortOut } from './kinds.ts';
import type { Video } from './videos.ts';

const video = (path: string, added = 0): Video => ({
  path, file: path.split('\\').at(-1)!, duration: 3000, width: 0, height: 0, modified: 0, added, size: 0,
});

test('episodes are read however they are written', () => {
  const read = (file: string) => {
    const episode = episodeOf(file);
    return episode && [episode.season, episode.number];
  };
  assert.deepEqual(read('The.Wire.S01E02.1080p.mkv'), [1, 2]);
  assert.deepEqual(read('Show 1x02.mkv'), [1, 2]);
  assert.deepEqual(read('Show - Episode 3.mp4'), [null, 3]);
  assert.deepEqual(read('Season 2 Episode 11.mp4'), [2, 11]);
  assert.deepEqual(read('الحارة الحلقة ٣.mp4'), [null, 3]);
  assert.equal(read('Film 1920x1080.mkv'), null);
  assert.equal(read('Blade Runner 2049.mkv'), null);
  assert.equal(episodeName('a S01E05.mkv'), 'Season 1, episode 5');
});

const series = [1, 2, 3].map((n) => video(`D:\\Films\\Rivers\\Rivers S01E0${n}.mkv`, n));
const films = [video('D:\\Films\\Ferry.mkv', 900), video('D:\\Films\\Pair\\Pair Episode 1.mkv')];
const lessons = [1, 2, 10].map((n) => video(`F:\\Grade 12\\Mechanics\\${n} Lesson ${n}.mp4`));
const folders = ['D:\\Films', 'F:\\Grade 12', 'D:\\Music'];
const songs = [{ path: 'D:\\Music\\a.flac' }];
const all = [...series, ...films, ...lessons];

test('each folder is read for what it holds, and a choice wins over that', () => {
  const sorted = sortOut(folders, {}, all, songs);
  assert.deepEqual(sorted.kinds, { 'D:\\Films': 'films', 'F:\\Grade 12': 'courses', 'D:\\Music': 'music' });
  assert.deepEqual(sorted.series.map((shelf) => shelf.name), ['Rivers']);
  assert.deepEqual(sorted.courses.map((shelf) => shelf.videos.map((v) => v.file[0])), [['1', '2', '1']]);
  assert.equal(sorted.films.length, 2);

  const changed = sortOut(folders, { 'F:\\Grade 12': 'films', 'D:\\Films': 'nonsense' }, all, songs);
  assert.equal(changed.courses.length, 0);
  assert.equal(changed.films.length, 5);
});

test('films in a music folder are still shown', () => {
  const concert = video('D:\\Music\\Concert.mkv');
  const sorted = sortOut(folders, {}, [concert], [...songs, { path: 'D:\\Music\\b.flac' }]);
  assert.equal(sorted.kinds['D:\\Music'], 'music');
  assert.deepEqual(sorted.films, [concert]);
});

test('a file belongs to the deepest folder, and names that only begin alike are apart', () => {
  const find = finder(['D:\\Music', 'E:\\', 'D:\\Music\\Rock']);
  assert.equal(find('d:/music/rock/a.flac'), 'D:\\Music\\Rock');
  assert.equal(find('E:\\a.flac'), 'E:\\');
  assert.equal(find('D:\\Music Videos\\a.mkv'), null);
});

const played = (v: Video, more: Partial<Entry>): Entry => ({
  key: v.path.toLowerCase(), path: v.path, name: v.file, kind: 'video',
  position: 0, duration: 3000, finished: false, openedAt: 0, ...more,
});

test('a series goes on with the next episode, once', () => {
  const sorted = sortOut(folders, {}, all, songs);
  const going = goingOn(
    [
      played(series[0]!, { finished: true }),
      played(films[0]!, { position: 600 }),
      played(lessons[1]!, { position: 100, finished: true }),
      played(lessons[0]!, { position: 700 }),
    ],
    sorted,
    15,
  );
  assert.deepEqual(going.map(({ kind, number, position }) => [kind, number, position]), [
    ['series', 2, 0],
    ['film', 0, 600],
    ['course', 2, 100],
  ]);
  assert.deepEqual(goingOn([played(series[2]!, { finished: true })], sorted, 15), []);
});

test('an episode watched out of turn is stepped over', () => {
  const sorted = sortOut(folders, {}, all, songs);
  const going = goingOn(
    [played(series[0]!, { finished: true }), played(series[1]!, { finished: true })], sorted, 15);
  assert.equal(going[0]!.number, 3);
});

test('what was added this week is grouped, newest first', () => {
  const sorted = sortOut(folders, {}, all, songs);
  const fresh = addedThisWeek(sorted, [], 604_801);
  assert.deepEqual(fresh.map((item) => [item.kind, item.added]), [['film', 900], ['series', 3]]);
  assert.equal(fresh[1]!.kind === 'series' && fresh[1]!.fresh.length, 2);
});

test('the number that orders a lesson is not part of its name', () => {
  assert.equal(lessonTitle('07 Damped oscillations.mp4'), 'Damped oscillations');
  assert.equal(lessonTitle('01.mp4'), '01');
  assert.equal(lessonTitle('الدرس 1 المقدمة.mp4'), 'الدرس 1 المقدمة');
});
