import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MediaTrack } from '../engine/types.ts';
import { pictureFacts, soundFacts } from './facts.ts';

const track = (rest: Partial<MediaTrack>): MediaTrack => ({
  id: '0',
  type: 'video',
  codec: 'h264',
  playable: true,
  ...rest,
});

const probe = (copyVideo: boolean, copyAudio: boolean) => ({
  copyVideo,
  copyAudio,
  audioCopies: { 1: copyAudio, 2: true },
});

test('a film says what it is and how it is played', () => {
  const film = [track({ width: 1920, height: 1080 })];
  assert.equal(
    pictureFacts(film, probe(true, true), 8),
    '1920 × 1080, H.264, played as is',
  );
  assert.equal(
    pictureFacts([track({ codec: 'hevc' })], probe(false, true), 10),
    'HEVC 10-bit, converted',
  );
  assert.equal(
    pictureFacts(film, probe(true, false), null),
    '1920 × 1080, H.264, sound converted',
  );
});

test('the sound that is on is the one spoken for', () => {
  const film = [track({})];
  assert.equal(pictureFacts(film, probe(true, false), null, '1'), 'H.264, sound converted');
  assert.equal(pictureFacts(film, probe(true, false), null, '2'), 'H.264, played as is');
});

test('nothing is said about what was not inspected', () => {
  assert.equal(pictureFacts([], probe(true, true), null), '');
  assert.equal(pictureFacts([track({})], null, null), '');
});

test('sound is named by its speakers and its codec', () => {
  const sound = (channels: number | undefined, codec: string) =>
    soundFacts(track({ type: 'audio', codec, ...(channels ? { channels } : {}) }));
  assert.equal(sound(6, 'eac3'), '5.1, E-AC-3');
  assert.equal(sound(2, 'aac'), 'Stereo, AAC');
  assert.equal(sound(3, 'pcm_s16le'), '3 channels, PCM');
  assert.equal(sound(undefined, 'flac'), 'FLAC');
});
