import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as q from './queue.ts';

const songs = ['a', 'b', 'c', 'd', 'e'];
const queue = (patch: Partial<q.Queue> = {}, at = 0) => q.start({ ...q.EMPTY, ...patch }, songs, at);

/** Repeatable randomness, so a failure can be read twice. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

test('starts on the track that was picked, shuffled or not', () => {
  assert.equal(q.current(queue({}, 2)), 'c');
  for (let seed = 1; seed < 50; seed += 1) {
    const shuffled = q.start({ ...q.EMPTY, shuffle: true }, songs, 2, seeded(seed));
    assert.equal(q.current(shuffled), 'c');
    assert.deepEqual([...shuffled.order].sort(), [0, 1, 2, 3, 4]);
  }
});

test('Next leaves a repeated track; its end does not', () => {
  const repeating = queue({ repeat: 'one' }, 1);
  assert.equal(q.current(q.next(repeating)!), 'c');
  const end = q.finished(repeating)!;
  assert.equal(end.again, true);
  assert.equal(q.current(end.queue), 'b');
});

test('stops at the end unless repeating', () => {
  assert.equal(q.next(queue({}, 4)), null);
  assert.equal(q.finished(queue({}, 4)), null);
  assert.equal(q.current(q.next(queue({ repeat: 'all' }, 4))!), 'a');
  assert.equal(q.previous(queue()), null);
  assert.equal(q.current(q.previous(queue({ repeat: 'all' }))!), 'e');
});

test('one track on repeat plays again and offers no Next', () => {
  const alone = q.start({ ...q.EMPTY, repeat: 'all' }, ['a'], 0);
  assert.equal(q.hasNext(alone), false);
  assert.equal(q.finished(alone)!.again, true);
});

test('a shuffle that wraps is a new one, and never repeats the last track', () => {
  const openers = new Set<string>();
  for (let seed = 1; seed < 200; seed += 1) {
    const random = seeded(seed);
    let at = q.start({ ...q.EMPTY, shuffle: true, repeat: 'all' }, songs, 0, random);
    for (let i = 0; i < 4; i += 1) at = q.next(at, random)!;
    const last = q.current(at);
    const wrapped = q.next(at, random)!;
    assert.notEqual(q.current(wrapped), last);
    openers.add(q.current(wrapped)!);
  }
  assert.ok(openers.size > 2, 'the first track after a wrap varies');
});

test('jumping in a shuffle skips nothing', () => {
  const at: q.Queue = { items: songs, order: [0, 3, 1, 4, 2], cursor: 1, shuffle: true, repeat: 'off' };
  const later = q.jump(at, 2)!;
  assert.equal(q.current(later), 'c');
  assert.deepEqual(q.upcoming(later).map((i) => songs[i]), ['b', 'e']);
  const earlier = q.jump(at, 0)!;
  assert.equal(q.current(earlier), 'a');
  assert.deepEqual(q.upcoming(earlier).map((i) => songs[i]), ['b', 'e', 'c']);
});

test('play next keeps its order and does not disturb a shuffle', () => {
  const at: q.Queue = { ...queue(), order: [4, 0, 3, 1, 2], cursor: 1, shuffle: true, repeat: 'off' };
  const added = q.insertNext(at, ['x', 'y']);
  assert.equal(q.current(added), 'a');
  assert.deepEqual(q.upcoming(added).map((i) => added.items[i]), ['x', 'y', 'd', 'b', 'c']);
});

test('taking a track out keeps the place', () => {
  const at = queue({}, 2);
  assert.equal(q.current(q.removeAt(at, 0)), 'c');
  assert.equal(q.current(q.removeAt(at, 4)), 'c');
  // The one playing: what follows is still what would have followed.
  assert.equal(q.current(q.next(q.removeAt(at, 2))!), 'd');
  assert.equal(q.current(q.next(q.removeAt(queue({}, 0), 0))!), 'b');
});

test('shuffle off goes back to the written order on the same track', () => {
  const on = q.setShuffle(queue({}, 3), true, seeded(7));
  assert.equal(q.current(on), 'd');
  const off = q.setShuffle(on, false);
  assert.equal(q.current(off), 'd');
  assert.deepEqual(off.order, [0, 1, 2, 3, 4]);
});

test('a folder is adopted only while its file is still the one playing', () => {
  const alone = q.start(q.EMPTY, ['c'], 0);
  assert.equal(q.current(q.adopt(alone, songs)), 'c');
  assert.equal(q.adopt(alone, songs).items.length, 5);
  assert.equal(q.adopt(alone, ['x', 'y']), alone);
});

test('what is still to come can be put in another order', () => {
  const plain = queue({}, 1);
  const moved = q.moveUpcoming(plain, 1, 0);
  assert.deepEqual(moved.items, ['a', 'b', 'd', 'c', 'e']);
  assert.equal(q.current(moved), 'b');

  const shuffled = { ...plain, shuffle: true, order: [1, 3, 0, 2, 4], cursor: 0 };
  const after = q.moveUpcoming(shuffled, 0, 2);
  assert.deepEqual(after.order, [1, 0, 2, 3, 4]);
  assert.equal(after.items, shuffled.items);
  assert.equal(q.moveUpcoming(plain, 0, 9), plain);
});

test('what somebody added is told apart, and stays so as the queue changes', () => {
  const names = (at: q.Queue) => q.upcoming(at).map((place) => at.items[place]! + (at.own[place] ? '+' : ''));
  let at = q.append(queue({}, 2), ['x', 'y']);
  assert.deepEqual(names(at), ['d', 'e', 'x+', 'y+']);
  at = q.insertNext(at, ['n']);
  assert.deepEqual(names(at), ['n+', 'd', 'e', 'x+', 'y+']);
  at = q.moveUpcoming(q.removeAt(at, at.items.indexOf('d')), 0, 1);
  assert.deepEqual(names(at), ['e', 'n+', 'x+', 'y+']);
  for (let seed = 1; seed < 20; seed += 1) {
    const shuffled = names(q.setShuffle(at, true, seeded(seed)));
    assert.deepEqual(shuffled.slice(-3), ['n+', 'x+', 'y+']);
    assert.deepEqual(shuffled.slice(0, -3).sort(), ['a', 'b', 'e']);
  }
  assert.deepEqual(names(q.start(at, songs, 0)), ['b', 'c', 'd', 'e']);
  assert.deepEqual(names(q.append(q.EMPTY, ['x'])), ['x+']);
});
