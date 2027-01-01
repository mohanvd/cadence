import assert from 'node:assert/strict';
import { test } from 'node:test';
import { container, page, until } from '../test/page.ts';

const { shell } = await import('../test/desktop.ts');
const { usePlayerStore } = await import('./playerStore.ts');

const now = usePlayerStore.getState;
const open = (name: string) =>
  now().openSource({ kind: 'path', path: `D:\\Films\\${name}`, name }, container);

const NOT_SUPPORTED = 4;

/** Open a file the webview refuses, and say what the viewer is told. */
async function refusalOf(name: string): Promise<string> {
  page.onFile = (video) => video.refuse(NOT_SUPPORTED);
  await open(name);
  await until('the message', () => now().error !== null);
  return now().error!;
}

test('a file FFmpeg cannot read either is called damaged', async () => {
  shell.probe = null;
  assert.equal(await refusalOf('Damaged.mp4'), 'This file is damaged or incomplete.');
});

test('a file is not called damaged when there was no FFmpeg to ask', async () => {
  shell.probe = null;
  shell.ffmpeg = false;
  assert.equal(await refusalOf('Odd.mp4'), 'This file is in a format Terso cannot play.');
  shell.ffmpeg = true;
});

test('a file that has gone is not called damaged', async () => {
  shell.probe = null;
  shell.there = false;
  assert.match(await refusalOf('Gone.mp4'), /^It is not where it was\./);
  shell.there = true;
});
