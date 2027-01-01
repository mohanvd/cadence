import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partAt, partsOf } from './chapters.ts';

const chapter = (start: number, end: number, title = '') => ({ start, end, title });

test('chapters are made to cover the whole film', () => {
  const parts = partsOf([chapter(2, 9, 'Dawn'), chapter(10, 20, ' Noon '), chapter(120, 130)], 100);
  assert.deepEqual(parts, [chapter(0, 10, 'Dawn'), chapter(10, 100, 'Noon')]);
});

test('one chapter, or none, is one line', () => {
  assert.deepEqual(partsOf([], 60), [chapter(0, 60)]);
  assert.deepEqual(partsOf([chapter(0, 60, 'All of it')], 60), [chapter(0, 60)]);
  assert.deepEqual(partsOf([chapter(0, 1), chapter(0, 60)], 60), [chapter(0, 60)]);
  assert.deepEqual(partsOf([chapter(0, 1)], 0), []);
});

test('a moment is in the last part that has begun', () => {
  const parts = partsOf([chapter(0, 10), chapter(10, 20), chapter(20, 30)], 30);
  assert.deepEqual([0, 9.9, 10, 25, 30].map((time) => partAt(parts, time)), [0, 0, 1, 2, 2]);
});
