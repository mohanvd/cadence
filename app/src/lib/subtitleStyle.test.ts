import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adoptSubtitleStyle, DEFAULT_SUBTITLE_STYLE, sanitizeSubtitleStyle } from './subtitleStyle.ts';

const FORMER = {
  family: 'sans',
  size: 100,
  color: '#ffffff',
  opacity: 100,
  backgroundColor: '#000000',
  backgroundOpacity: 75,
  edge: 'shadow',
};

test('a style nobody changed becomes the new default', () => {
  assert.deepEqual(adoptSubtitleStyle(FORMER), DEFAULT_SUBTITLE_STYLE);
  assert.deepEqual(adoptSubtitleStyle(null), DEFAULT_SUBTITLE_STYLE);
});

test('a style somebody chose is kept whole', () => {
  const chosen = { ...FORMER, color: '#ffff00' };
  assert.deepEqual(adoptSubtitleStyle(chosen), chosen);
});

test('one value that means nothing does not cost the others', () => {
  const style = sanitizeSubtitleStyle({ ...FORMER, size: '18px', color: '#ffff00' });
  assert.equal(style.size, DEFAULT_SUBTITLE_STYLE.size);
  assert.equal(style.color, '#ffff00');
});
