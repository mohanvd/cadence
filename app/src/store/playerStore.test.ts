import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { container, page, until } from '../test/page.ts';

const { shell } = await import('../test/desktop.ts');
const { forget } = await import('../engine/decoding.ts');
const { usePlayerStore } = await import('./playerStore.ts');

const now = usePlayerStore.getState;
const open = (name: string) =>
  now().openSource({ kind: 'path', path: `D:\\Films\\${name}`, name }, container);

const NOT_SUPPORTED = 4;

// A stream left open waits for a playhead that is never going to move.
afterEach(() => now().closeSource());

/** Open a file the webview refuses, and say what the viewer is told. */
async function refusalOf(name: string): Promise<string> {
  page.onFile = (video) => video.refuse(NOT_SUPPORTED);
  await open(name);
  await until('the message', () => now().error !== null);
  return now().error!;
}

test('a file FFmpeg cannot read either is called damaged', async () => {
  shell.probe = null;
  assert.equal(await refusalOf('Damaged.mp4'), 'This file is damaged or incomplete.');
});

test('a file is not called damaged when there was no FFmpeg to ask', async () => {
  shell.probe = null;
  shell.ffmpeg = false;
  assert.equal(await refusalOf('Odd.mp4'), 'This file is in a format Terso cannot play.');
  shell.ffmpeg = true;
});

test('a file that has gone is not called damaged', async () => {
  shell.probe = null;
  shell.there = false;
  assert.match(await refusalOf('Gone.mp4'), /^It is not where it was\./);
  shell.there = true;
});

/** A film with two sound tracks, which the webview opens by itself. */
const FILM = {
  streams: [
    { index: 0, codec_type: 'video', codec_name: 'h264' },
    { index: 1, codec_type: 'audio', codec_name: 'aac' },
    { index: 2, codec_type: 'audio', codec_name: 'aac' },
  ],
  format: { format_name: 'mov,mp4', duration: '3600' },
};

/** Refuse what the newest element was given, and wait for the one that replaces it. */
async function refused() {
  const before = page.videos.at(-1)!;
  before.refuse(NOT_SUPPORTED);
  await until('another attempt', () => page.videos.at(-1) !== before && page.videos.at(-1)!.ranges.length > 0);
  return page.videos.at(-1)!;
}

test('a paused film the webview refuses stays paused when it is opened another way', async () => {
  forget();
  shell.probe = FILM;
  page.onFile = () => {};
  await open('Two sounds.mp4');
  now().pause();
  // Going through FFmpeg is the only way to another sound track, so this opens it again.
  now().selectAudioTrack('2');
  await until('the stream', () => now().backend === 'stream' && page.videos.at(-1)!.ranges.length > 0);
  const video = await refused();
  assert.equal(video.played, 0);
  assert.equal(now().paused, true);
});

test('a film refused before it has played plays, even from a saved position', async () => {
  forget();
  shell.probe = FILM;
  page.onFile = () => {};
  let stop = () => {};
  const placed = new Promise<void>((done) => {
    stop = usePlayerStore.subscribe((state) => {
      if (!state.engine) return;
      stop();
      // Put where it was left, and refused, before it has been told to play.
      state.seek(600);
      assert.equal(now().paused, true);
      page.videos.at(-1)!.refuse(NOT_SUPPORTED);
      done();
    });
  });
  void open('Left halfway.mp4');
  await placed;
  await until('the stream', () => now().backend === 'stream' && page.videos.at(-1)!.ranges.length > 0);
  assert.equal(page.asked.at(-1), 600);
  assert.equal(now().paused, false);
});
