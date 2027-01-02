import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error It is JavaScript, and says its types in comments.
import { decodeSubtitle } from './subtitles.js';

const LINE = 'مرحبا بكم في الفيلم، وصلنا إلى الجزء الثاني من الاختبار';
/** The letters of `LINE` in windows-1256. */
const ARABIC = new Map(
  Array.from({ length: 128 }, (_, i) => [
    new TextDecoder('windows-1256').decode(Uint8Array.of(128 + i)),
    128 + i,
  ]),
);

test('a file says what its letters were written in, for whoever reads it next', () => {
  const utf8 = new TextEncoder().encode(LINE);
  assert.deepEqual(decodeSubtitle(utf8.buffer), { text: LINE, encoding: 'utf-8' });

  const old = Uint8Array.from(LINE, (letter) => ARABIC.get(letter) ?? letter.charCodeAt(0));
  assert.deepEqual(decodeSubtitle(old.buffer), { text: LINE, encoding: 'windows-1256' });
});
