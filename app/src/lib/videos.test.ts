import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qualityOf, shelvesOf, titleOf, type Video } from './videos.ts';

const video = (path: string): Video => ({
  path,
  file: path.split('\\').at(-1)!,
  duration: 1,
  width: 0,
  height: 0,
  modified: 0,
  size: 0,
});

test('release names lose what the release added', () => {
  assert.equal(titleOf('The.Wire.S01E02.1080p.BluRay.x264-GROUP.mkv'), 'The Wire S01E02');
  assert.equal(titleOf('Dune_Part_Two_2160p_WEB-DL.mkv'), 'Dune Part Two');
  assert.equal(titleOf('2001.A.Space.Odyssey.1968.mkv'), '2001 A Space Odyssey 1968');
});

test('a name somebody typed is left alone', () => {
  assert.equal(titleOf('Lecture 3. Limits 1080p.mp4'), 'Lecture 3. Limits 1080p');
  assert.equal(titleOf('holiday.mp4'), 'holiday');
  assert.equal(titleOf('1080p.mkv'), '1080p');
});

test('films are shelved by folder, in number order', () => {
  const shelves = shelvesOf([
    video('D:\\TV\\Dark\\Season 1\\ep10.mkv'),
    video('D:\\TV\\Dark\\Season 1\\ep2.mkv'),
    video('D:\\Films\\Arrival.mkv'),
  ]);
  assert.deepEqual(shelves.map((shelf) => shelf.name), ['Dark, Season 1', 'Films']);
  assert.deepEqual(shelves[0]!.videos.map((v) => v.file), ['ep2.mkv', 'ep10.mkv']);
});

test('a wide film is named by its width', () => {
  assert.equal(qualityOf({ width: 1920, height: 800 }), '1080p');
  assert.equal(qualityOf({ width: 3840, height: 1600 }), '4K');
  assert.equal(qualityOf({ width: 0, height: 0 }), '');
});
