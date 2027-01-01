import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cuesAt, nextChange } from './cues.ts';

const cue = (startTime: number, endTime: number) => ({ startTime, endTime });
const LINES = [cue(1, 3), cue(2, 5), cue(2, 6), cue(8, 9)];

test('a line shows from its start until its end', () => {
  assert.deepEqual(cuesAt(LINES, 0.999), []);
  assert.deepEqual(cuesAt(LINES, 1), [LINES[0]]);
  assert.deepEqual(cuesAt(LINES, 3), [LINES[2], LINES[1]]);
  assert.deepEqual(cuesAt(LINES, 9), []);
});

test('the next change is whichever comes first', () => {
  assert.equal(nextChange(LINES, 0), 1);
  assert.equal(nextChange(LINES, 1), 2);
  assert.equal(nextChange(LINES, 2), 3);
  assert.equal(nextChange(LINES, 6), 8);
  assert.equal(nextChange(LINES, 9), null);
});
