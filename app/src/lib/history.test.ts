import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endMargin, opened, progressOf, reached, restored, unfinished, type Entry } from './history.ts';

const film = (name: string) => ({ key: name, path: name, name, kind: 'video' as const });

test('opening a file again keeps its place and brings it to the front', () => {
  let list = opened([], film('a'), 1);
  list = reached(list, 'a', 300, 6000);
  list = opened(list, film('b'), 2);
  list = opened(list, film('a'), 3);
  assert.deepEqual(list.map((entry) => entry.key), ['a', 'b']);
  assert.equal(list[0]!.position, 300);
  assert.equal(progressOf(list[0]), 0.05);
});

test('reaching the credits finishes a file, and it starts over next time', () => {
  const list = reached(opened([], film('a'), 1), 'a', 5950, 6000);
  assert.equal(list[0]!.finished, true);
  assert.equal(list[0]!.position, 0);
  assert.deepEqual(unfinished(list, 15), []);
});

test('the end is a share of the length, within reason', () => {
  assert.equal(endMargin(60), 5);
  assert.equal(endMargin(3600), 72);
  assert.equal(endMargin(20000), 180);
});

test('music does not push films out', () => {
  let list = opened([], film('a'), 0);
  for (let i = 0; i < 500; i += 1) {
    list = opened(list, { key: `s${i}`, path: `s${i}`, name: `s${i}`, kind: 'music' }, i);
  }
  assert.equal(list.filter((entry) => entry.kind === 'music').length, 200);
  assert.ok(list.some((entry) => entry.key === 'a'));
});

test('a damaged list keeps what can be read', () => {
  const good: Entry = { ...film('a'), position: 1, duration: 2, finished: false, openedAt: 3 };
  assert.deepEqual(restored([null, 4, { key: 'x' }, good, { ...good, key: 'b', position: NaN }]), [
    good,
    { ...good, key: 'b', position: 0 },
  ]);
  assert.deepEqual(restored('nonsense'), []);
});
