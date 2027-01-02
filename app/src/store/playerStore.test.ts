import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { container, page, until } from '../test/page.ts';

const { say, shell } = await import('../test/desktop.ts');
const { forget } = await import('../engine/decoding.ts');
const { usePlayerStore } = await import('./playerStore.ts');
const { useSettings } = await import('./settingsStore.ts');

const now = usePlayerStore.getState;
const open = (name: string) =>
  now().openSource({ kind: 'path', path: `D:\\Films\\${name}`, name }, container);

const NOT_SUPPORTED = 4;

// What follows is about the other engines, until it says otherwise.
beforeEach(() => useSettings.getState().set({ newEngine: false }));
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

/* ── Films, which libmpv has first ── */

test('a film is given to libmpv, and music and links are not', async () => {
  useSettings.getState().set({ newEngine: true });
  shell.refuses = null;
  shell.probe = FILM;
  page.onFile = () => {};
  await open('Film.mkv');
  assert.equal(now().backend, 'mpv');
  assert.equal(now().paused, false);

  shell.probe = { ...FILM, streams: FILM.streams.slice(1) };
  await open('Song.m4a');
  assert.equal(now().backend, 'native');
  await now().openSource({ kind: 'url', url: 'https://example.com/a.mp4', name: 'a.mp4' }, container);
  assert.equal(now().backend, 'native');
});

test('a film libmpv cannot show is opened by the other engine, where it was', async () => {
  forget();
  useSettings.getState().set({ newEngine: true });
  shell.refuses = 'no picture came up in time';
  shell.probe = FILM;
  page.onFile = () => {};
  const before = shell.opened.length;
  await open('Refused.mp4');
  await until('the other engine', () => now().backend === 'native' && !now().paused);
  // Asked once, and not again when the other engine changes its own mind.
  await refused();
  assert.equal(now().backend, 'stream');
  assert.equal(shell.opened.length, before + 1);
  assert.equal(now().error, null);
});

test('a film that stops halfway is opened again by libmpv, from there', async () => {
  useSettings.getState().set({ newEngine: true });
  shell.refuses = null;
  shell.probe = FILM;
  await open('Halfway.mkv');
  say({ paused: false, time: 900 });
  await until('the position', () => now().currentTime === 900);
  const before = shell.opened.length;
  say(null, 'the disk went away');
  await until('the second try', () => shell.opened.length === before + 1 && !now().loading);
  assert.equal(now().backend, 'mpv');
  assert.equal(shell.opening?.start, 900);
});

test('a film that keeps stopping goes to the other engine, from there', async () => {
  forget();
  useSettings.getState().set({ newEngine: true });
  shell.refuses = null;
  shell.probe = FILM;
  page.onFile = () => {};
  const before = shell.opened.length;
  await open('Stops.mp4');
  for (const time of [900, 901, 902]) {
    const opened = shell.opened.length;
    say({ paused: false, time });
    await until('the position', () => now().currentTime === time);
    say(null, 'the disk went away');
    if (time < 902) await until('another try', () => shell.opened.length === opened + 1 && !now().loading);
  }
  await until('the other engine', () => now().backend === 'native');
  // Three tries of libmpv's, and then not a fourth.
  assert.equal(shell.opened.length, before + 3);
  assert.equal(now().currentTime, 902);
  assert.equal(now().error, null);
});

test('the switch in Settings keeps libmpv out of it', async () => {
  forget();
  shell.refuses = null;
  shell.probe = FILM;
  page.onFile = () => {};
  const before = shell.opened.length;
  await open('Film.mp4');
  assert.equal(now().backend, 'native');
  assert.equal(shell.opened.length, before);
});
