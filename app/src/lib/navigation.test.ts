import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  back,
  begin,
  canBack,
  canForward,
  forward,
  overlay,
  visit,
  withoutPlayer,
} from './navigation.ts';

const album = { section: 'albums', id: 'a' } as const;
const albums = { section: 'albums', id: null } as const;

test('back walks through pages and forward returns', () => {
  let trail = visit(visit(begin('home'), albums), album);
  trail = back(trail);
  assert.deepEqual(trail.view.page, albums);
  trail = back(trail);
  assert.equal(trail.view.page.section, 'home');
  assert.equal(canBack(trail), false);
  trail = forward(forward(trail));
  assert.deepEqual(trail.view.page, album);
  assert.equal(canForward(trail), false);
  assert.equal(trail.past.length, 2);
});

test('back closes Settings, then the player, and only then moves', () => {
  let trail = visit(begin('home'), album);
  trail = overlay(overlay(trail, { player: true }), { settings: true });
  trail = back(trail);
  assert.deepEqual([trail.view.settings, trail.view.player], [false, true]);
  trail = back(trail);
  assert.deepEqual(trail.view.page, album);
  assert.equal(trail.view.player, false);
  trail = back(trail);
  assert.equal(trail.view.page.section, 'home');
});

test('going to the page already open is not a move', () => {
  const trail = visit(begin('home'), album);
  assert.equal(visit(trail, { ...album }), trail);
});

test('choosing the same page from the player puts the player away', () => {
  const trail = overlay(visit(begin('home'), album), { player: true });
  const next = visit(trail, { ...album });
  assert.equal(next.view.player, false);
  assert.equal(next.past.length, 1);
});

test('a new move forgets what forward led to', () => {
  const trail = visit(back(visit(begin('home'), albums)), album);
  assert.equal(canForward(trail), false);
});

test('forward does not lead back into a player that was closed', () => {
  const trail = back(overlay(visit(begin('home'), album), { player: true }));
  assert.equal(canForward(trail), true);
  assert.equal(canForward(withoutPlayer(trail)), false);
});
