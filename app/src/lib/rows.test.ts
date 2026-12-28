import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offsetsOf, rowAt, rowsBetween } from './rows.ts';

test('finds rows of different heights', () => {
  const offsets = offsetsOf([10, 100, 100, 10, 100]);
  assert.deepEqual(offsets, [0, 10, 110, 210, 220, 320]);
  assert.equal(rowAt(offsets, -50), 0);
  assert.equal(rowAt(offsets, 9), 0);
  assert.equal(rowAt(offsets, 10), 1);
  assert.equal(rowAt(offsets, 215), 3);
  assert.equal(rowAt(offsets, 9999), 4);
});

test('draws what is on screen and a little more', () => {
  const offsets = offsetsOf(Array.from({ length: 1000 }, () => 40));
  assert.deepEqual(rowsBetween(offsets, 4000, 4400, 2), { from: 98, to: 113 });
  assert.deepEqual(rowsBetween(offsets, -200, 100, 2), { from: 0, to: 5 });
  assert.deepEqual(rowsBetween([0], 0, 100, 2), { from: 0, to: 0 });
});
