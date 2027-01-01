import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movedHere } from './fingerprint.ts';
import { hasHistory, identified, moved, opened, reached, restored, type Entry } from './history.ts';

/** The shell's answers for a disk: what is on it, and which drives are plugged in. */
const disk = (files: string[], drives = ['C:', 'D:', 'E:']) => ({
  isGone: async (path: string) => drives.includes(path.slice(0, 2)) && !files.includes(path),
});

const file = (path: string) => ({
  key: path.toLowerCase(),
  path,
  name: path.split('\\').at(-1)!,
  kind: 'video' as const,
});

const watched = (path: string, fingerprint: string): Entry[] => {
  const entry = file(path);
  return identified(reached(opened([], entry, 1), entry.key, 900, 6000), entry.key, fingerprint);
};

/** What the store does when a file is opened, with the shell answering at once. */
async function open(list: Entry[], path: string, print: string, isGone: (p: string) => Promise<boolean>) {
  const { key } = file(path);
  const before = list.find((entry) => entry.key === key);
  let next = identified(opened(list, file(path), 2), key, print);
  if (hasHistory(before)) return next;
  const from = await movedHere(next.filter(hasHistory), path, print, isGone);
  if (from) next = moved(next, from.key, key);
  return next;
}

test('a renamed file keeps its place', async () => {
  const { isGone } = disk(['D:\\آخر.mkv']);
  const list = await open(watched('D:\\old.mkv', '9:a'), 'D:\\آخر.mkv', '9:a', isGone);
  assert.deepEqual(list.map((entry) => [entry.name, entry.position]), [['آخر.mkv', 900]]);
});

test('a file moved to another drive keeps its place', async () => {
  const { isGone } = disk(['E:\\Films\\a.mkv']);
  const list = await open(watched('D:\\a.mkv', '9:a'), 'E:\\Films\\a.mkv', '9:a', isGone);
  assert.deepEqual(list.map((entry) => [entry.path, entry.position]), [['E:\\Films\\a.mkv', 900]]);
});

test('a copy starts from the beginning, and the first keeps its place', async () => {
  const { isGone } = disk(['D:\\a.mkv', 'E:\\a.mkv']);
  const list = await open(watched('D:\\a.mkv', '9:a'), 'E:\\a.mkv', '9:a', isGone);
  assert.deepEqual(list.map((entry) => [entry.path, entry.position]), [
    ['E:\\a.mkv', 0],
    ['D:\\a.mkv', 900],
  ]);
});

test('a file on an unplugged drive has not moved', async () => {
  const { isGone } = disk(['D:\\a.mkv'], ['C:', 'D:']);
  const list = await open(watched('E:\\a.mkv', '9:a'), 'D:\\a.mkv', '9:a', isGone);
  assert.equal(list.find((entry) => entry.path === 'E:\\a.mkv')!.position, 900);
  assert.equal(list.find((entry) => entry.path === 'D:\\a.mkv')!.position, 0);
});

test('history from 0.10.2 is kept, and gains a fingerprint when it is opened', async () => {
  const [old] = watched('D:\\a.mkv', '');
  const { fingerprint: _none, ...saved } = old!;
  let list = restored(JSON.parse(JSON.stringify([saved])));
  assert.equal(list[0]!.position, 900);
  assert.equal('fingerprint' in list[0]!, false);

  // Without one it matches nothing, and is not dropped for that.
  const { isGone } = disk(['D:\\b.mkv', 'D:\\a.mkv']);
  list = await open(list, 'D:\\b.mkv', '9:b', isGone);
  assert.equal(list.length, 2);

  list = await open(list, 'D:\\a.mkv', '9:a', isGone);
  assert.equal(list[0]!.position, 900);
  assert.equal(restored(JSON.parse(JSON.stringify(list)))[0]!.fingerprint, '9:a');
});

test('a place already kept at the new path is not replaced', async () => {
  const { isGone } = disk(['E:\\a.mkv']);
  const both = [...reached(opened([], file('E:\\a.mkv'), 3), 'e:\\a.mkv', 50, 6000), ...watched('D:\\a.mkv', '9:a')];
  const list = await open(both, 'E:\\a.mkv', '9:a', isGone);
  assert.deepEqual(list.map((entry) => entry.position), [50, 900]);
});
