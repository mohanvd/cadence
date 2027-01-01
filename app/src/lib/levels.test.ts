import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barsOf } from './levels.ts';

test('every moment of a recording is under one bar or another', () => {
  const levels = Array.from({ length: 600 }, () => 0);
  for (let at = 0; at < 600; at += 1) {
    const spike = [...levels];
    spike[at] = 255;
    for (const count of [96, 52, 600, 700]) assert.ok(barsOf(spike, count).includes(1), `${at} of ${count}`);
  }
  assert.equal(barsOf(levels, 96).length, 96);
  assert.deepEqual(barsOf([], 96), []);
});
