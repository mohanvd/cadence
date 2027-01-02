import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { container } from '../../test/page.ts';

const { PLAYING, say, shell } = await import('../../test/desktop.ts');
const { MpvBackend } = await import('./MpvBackend.ts');

const LOOK = {
  zoom: 1, x: 0, y: 0, brightness: 100, contrast: 100, saturation: 100, hue: 0, glow: false, hidden: false,
};

function closed(t: TestContext) {
  shell.refuses = null;
  const backend = new MpvBackend({
    container: 'matroska',
    tracks: [{ id: '0', type: 'video', codec: 'hevc', default: true, playable: true, width: 3840, height: 2160, transfer: 'smpte2084' }],
    durationHint: PLAYING.duration,
    backend: 'mpv',
    reason: '',
    copyVideo: true,
    copyAudio: true,
    audioFallbacks: {},
    audioCopies: {},
  });
  t.after(() => backend.destroy());
  backend.attach(container);
  return backend;
}

async function playing(t: TestContext, startAt = 0) {
  const backend = closed(t);
  backend.setVolume(2);
  backend.setRate(1.5);
  await backend.load({ kind: 'path', path: 'D:\\film.mkv', name: 'film.mkv' }, startAt);
  shell.orders = [];
  return backend;
}

const seeks = () => shell.orders.flatMap((order) => (order.do === 'seek' ? [order.to] : []));

test('what was chosen before the film was open is what it opens with', async (t) => {
  const backend = await playing(t, 60);
  assert.deepEqual(shell.opening, { path: 'D:\\film.mkv', start: 60, gain: 2, muted: false, rate: 1.5, width: 3840, height: 2160, transfer: 'smpte2084', look: { fill: false, ...LOOK } });
  assert.equal(backend.state.currentTime, 60);
  assert.equal(document.documentElement.dataset.picture, 'under');
});

test('many seeks at once become the first and the last', async (t) => {
  const backend = await playing(t);
  for (let to = 10; to <= 200; to += 10) backend.seek(to);
  assert.deepEqual(seeks(), [10]);
  // Still on its way, and the thumb stays where it was put.
  say({ time: 3 });
  assert.equal(backend.state.currentTime, 200);
  say({ time: 10, arrivals: 2 });
  assert.deepEqual(seeks(), [10, 200]);
  assert.equal(backend.state.seeking, true);
  say({ time: 200, arrivals: 3 });
  assert.equal(backend.state.seeking, false);
  assert.equal(backend.state.currentTime, 200);
});

test('a seek that is refused leaves the film where it is, and the next one goes', async (t) => {
  const backend = await playing(t);
  say({ time: 5 });
  backend.seek(300);
  backend.seek(400);
  // Refused: answered, from where it already was.
  say({ time: 5.1, arrivals: 2 });
  assert.deepEqual(seeks(), [300, 400]);
  say({ time: 5.2, arrivals: 3 });
  assert.equal(backend.state.seeking, false);
  assert.equal(backend.state.currentTime, 5.2);
});

test('a seek that is never answered does not hold up the clock for good', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const backend = await playing(t);
  backend.seek(300);
  backend.seek(400);
  say({ time: 7 });
  assert.deepEqual(seeks(), [300]);
  t.mock.timers.tick(10_000);
  // The one that was waiting is tried in its place.
  assert.deepEqual(seeks(), [300, 400]);
  t.mock.timers.tick(10_000);
  assert.equal(backend.state.seeking, false);
  assert.equal(backend.state.currentTime, 7);
});

test('a film that had ended has not ended again when it is sought back', async (t) => {
  const backend = await playing(t);
  let ends = 0;
  backend.on('ended', () => (ends += 1));
  say({ time: 3600, ended: true });
  assert.equal(ends, 1);
  backend.seek(20);
  say({ time: 3600, ended: true });
  assert.equal(backend.state.ended, false);
  say({ time: 20, arrivals: 2 });
  assert.equal(ends, 1);
});

test('the button does not flicker while the shell catches up', async (t) => {
  const backend = await playing(t);
  await backend.play();
  say({ paused: true, time: 1 });
  assert.equal(backend.state.paused, false);
  say({ paused: false, time: 1 });
  say({ paused: true, time: 2 });
  assert.equal(backend.state.paused, true);
});

test('closing a film makes the page solid and tells the shell which one', async (t) => {
  const backend = await playing(t);
  backend.destroy();
  assert.equal(document.documentElement.dataset.picture, undefined);
  assert.equal(shell.closed.at(-1), shell.opened.at(-1));
});

test('settings made before the film is open reach it, the newest of each', async (t) => {
  const backend = closed(t);
  shell.orders = [];
  backend.setLook({ fit: 'cover', ...LOOK, zoom: 2 });
  backend.setLoop(false);
  backend.setLoop(true);
  void backend.setEqualizer([1, 2, 3, 4, 5]);
  backend.showSubtitle({ stream: '3' });
  backend.showSubtitle({ path: 'D:\\film.ass', encoding: 'windows-1256' });
  assert.deepEqual(shell.orders, []);

  await backend.load({ kind: 'path', path: 'D:\\film.mkv', name: 'film.mkv' });
  assert.deepEqual(shell.opening?.look, { fill: true, ...LOOK, zoom: 2 });
  assert.deepEqual(shell.orders.filter((order) => order.do !== 'look' && order.do !== 'play'), [
    { do: 'loop', on: true },
    { do: 'equalizer', bands: [1, 2, 3, 4, 5] },
    { do: 'subtitleFile', path: 'D:\\film.ass', encoding: 'windows-1256' },
  ]);
});

test('subtitles that go off are taken off, whichever kind they were', async (t) => {
  const backend = await playing(t);
  backend.showSubtitle({ stream: '3' });
  backend.showSubtitle(null);
  assert.deepEqual(shell.orders, [
    { do: 'track', kind: 'subtitle', stream: 3 },
    { do: 'track', kind: 'subtitle', stream: null },
  ]);
});

test('the time goes on between two messages, and stops with the film', async (t) => {
  let ms = 0;
  t.mock.method(performance, 'now', () => ms);
  const backend = await playing(t);
  void backend.play();
  say({ paused: false, time: 10 });
  ms += 100;
  // At one and a half times the speed.
  assert.ok(Math.abs(backend.now() - 10.15) < 1e-9);
  backend.pause();
  ms += 1000;
  assert.ok(Math.abs(backend.now() - 10.15) < 1e-9);
  backend.seek(300);
  assert.equal(backend.now(), 300);
});

test('bars are told in the page\'s own pixels, and once', async (t) => {
  devicePixelRatio = 1.5;
  t.after(() => void (devicePixelRatio = 1));
  const backend = await playing(t);
  say({ bars: { left: 0, top: 60, right: 0, bottom: 60 } });
  const { bars } = backend.state;
  assert.deepEqual(bars, { left: 0, top: 40, right: 0, bottom: 40 });
  say({ time: 1, bars: { left: 0, top: 60, right: 0, bottom: 60 } });
  assert.equal(backend.state.bars, bars);
});

test('a picture that could not be saved says so, without the shell\'s own words', async (t) => {
  const backend = await playing(t);
  assert.equal(await backend.capture(), true);
  shell.noCapture = 'mpv said -12';
  t.after(() => void (shell.noCapture = null));
  await assert.rejects(backend.capture(), { message: 'That picture could not be saved' });
  backend.setLook({ fit: 'contain', ...LOOK, hidden: true });
  assert.equal(await backend.capture(), false);
});
