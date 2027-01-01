import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { activeMenu, closeMenu, closeMenus, dismissMenu, openMenu, subscribeMenu } from './menus.ts';

beforeEach(closeMenus);

test('opening a panel closes the one already open, whichever they are', () => {
  openMenu('tracks', true);
  openMenu('speed');
  assert.equal(activeMenu(), 'speed');
  openMenu('tracks', true);
  assert.equal(activeMenu(), 'tracks');
});

test('a menu that reports closing late does not close the one after it', () => {
  openMenu('speed');
  openMenu('tracks', true);
  closeMenu('speed');
  assert.equal(activeMenu(), 'tracks');
});

test('a press elsewhere closes a menu and leaves the track panel', () => {
  openMenu('speed');
  dismissMenu();
  assert.equal(activeMenu(), null);
  openMenu('tracks', true);
  dismissMenu();
  assert.equal(activeMenu(), 'tracks');
});

test('everybody listening hears of a change, and only of a change', () => {
  let heard = 0;
  const stop = subscribeMenu(() => (heard += 1));
  openMenu('speed');
  openMenu('speed');
  closeMenus();
  stop();
  openMenu('speed');
  assert.equal(heard, 2);
});
