import assert from 'node:assert/strict';
import { test } from 'node:test';
import { all, clicked, inOrder, NOTHING, only, pointedAt, step } from './selection.ts';

const plain = { ctrlKey: false, metaKey: false, shiftKey: false };
const shift = { ...plain, shiftKey: true };
const ctrl = { ...plain, ctrlKey: true };

test('a click chooses one, Shift a range and Ctrl one more', () => {
  let selection = clicked(NOTHING, 3, plain);
  selection = clicked(selection, 6, shift);
  assert.deepEqual(inOrder(selection), [3, 4, 5, 6]);
  // The range is measured from where it started, not from where it ended.
  selection = clicked(selection, 1, shift);
  assert.deepEqual(inOrder(selection), [1, 2, 3]);
  selection = clicked(selection, 9, ctrl);
  selection = clicked(selection, 2, ctrl);
  assert.deepEqual(inOrder(selection), [1, 3, 9]);
});

test('a right-click keeps a selection it lands in', () => {
  const selection = clicked(only(1), 4, shift);
  assert.equal(pointedAt(selection, 2), selection);
  assert.deepEqual(inOrder(pointedAt(selection, 8)), [8]);
});

test('keys stay inside the list', () => {
  assert.equal(step('ArrowDown', -1, 10, 5), 0);
  assert.equal(step('ArrowUp', -1, 10, 5), 9);
  assert.equal(step('ArrowUp', 0, 10, 5), 0);
  assert.equal(step('PageDown', 8, 10, 5), 9);
  assert.equal(step('ArrowDown', 0, 0, 5), null);
  assert.equal(step('a', 0, 10, 5), null);
  assert.equal(all(3).picked.size, 3);
});
