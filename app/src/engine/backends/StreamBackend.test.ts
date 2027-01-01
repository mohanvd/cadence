import assert from 'node:assert/strict';
import { beforeEach, test, type TestContext } from 'node:test';
import { container, page, until, type Video } from '../../test/page.ts';

const { StreamBackend } = await import('./StreamBackend.ts');

const HOUR = 3600;

/** A film whose stream always stops ten seconds after it began. */
async function streaming(t: TestContext, startAt: number) {
  const backend = new StreamBackend({
    container: 'matroska',
    tracks: [{ id: '0', type: 'video', codec: 'h264', default: true, playable: true }],
    durationHint: HOUR,
    backend: 'stream',
    reason: '',
    copyVideo: true,
    copyAudio: true,
    audioFallbacks: {},
    audioCopies: {},
  });
  t.after(() => backend.destroy());
  backend.attach(container);
  const video: Video = page.videos.at(-1)!;
  await backend.load({ kind: 'path', path: 'film.mkv', name: 'film.mkv' }, startAt);
  const arrived = (end: number) => until(`the stream to reach ${end}`, () => video.ranges[0]?.[1] === end);
  await arrived(startAt + 10);
  return { backend, video, arrived };
}

beforeEach(() => {
  page.asked = [];
  page.finished = 0;
  page.stream = (start) => [start, start + 10];
});

test('a stream that stops early after a seek back does not end the film', async (t) => {
  const { backend, video, arrived } = await streaming(t, 500);
  // It has stopped early once already, and been picked up from there.
  video.currentTime = 510;
  await arrived(520);
  backend.seek(100);
  await arrived(110);
  video.currentTime = 110;
  await until('the stream to be picked up again', () => page.asked.length === 4 || page.finished > 0);
  assert.deepEqual(page.asked, [500, 510, 100, 110]);
  assert.equal(page.finished, 0);
});

test('a film with no more to give still ends, whatever was seeked inside the buffer', async (t) => {
  page.stream = (start) => [start, 510];
  const { backend, video } = await streaming(t, 500);
  backend.seek(505);
  video.currentTime = 510;
  await until('the film to end', () => page.finished > 0);
  // Once more from where it stopped, which brought nothing, and no more after that.
  assert.deepEqual(page.asked, [500, 510]);
});

test('a film played again after it ended is not ended early by where it stopped before', async (t) => {
  page.stream = (start) => (start < 500 ? [start, start + 10] : [start, 510]);
  const { backend, video, arrived } = await streaming(t, 500);
  video.currentTime = 510;
  await until('the film to end', () => page.finished > 0);
  video.say('ended');
  page.finished = 0;
  void backend.play();
  await arrived(10);
  video.currentTime = 10;
  await until('the stream to be picked up again', () => page.asked.length === 4 || page.finished > 0);
  assert.deepEqual(page.asked, [500, 510, 0, 10]);
  assert.equal(page.finished, 0);
});
