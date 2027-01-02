import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import '../test/page.ts';

const { useSession } = await import('./sessionStore.ts');
const { usePlayerStore } = await import('./playerStore.ts');
const { useViewStore } = await import('./viewStore.ts');

const ALBUM = ['D:\\Music\\1.flac', 'D:\\Music\\2.flac', 'D:\\Music\\3.flac'];
const session = useSession.getState;
const filling = () => useViewStore.getState().view.player;

beforeEach(() => {
  session().close();
  if (session().queue.shuffle) session().toggleShuffle();
});

test('shuffle is a way of playing, and starts nothing', () => {
  session().toggleShuffle();
  assert.equal(session().queue.shuffle, true);
  assert.equal(session().source, null);
  // And it is there for the next list.
  session().playAll(ALBUM, 'Album', 'albums:1');
  assert.equal(session().queue.shuffle, true);
  assert.deepEqual([...session().queue.order].sort(), [0, 1, 2]);
});

test('without it a list starts at its first song', () => {
  session().playAll(ALBUM, 'Album', 'albums:1');
  assert.equal(session().queue.cursor, 0);
  assert.equal(session().source?.name, '1.flac');
});

test('the button of the list that is playing pauses it', () => {
  let toggled = 0;
  const { togglePlay } = usePlayerStore.getState();
  usePlayerStore.setState({ togglePlay: () => void (toggled += 1) });
  session().playAll(ALBUM, 'Album', 'albums:1');
  session().next();
  const { queue } = session();
  session().playAll(ALBUM, 'Album', 'albums:1');
  assert.equal(toggled, 1);
  assert.equal(session().queue, queue, 'it is not started again');
  // Another list with the same title is another list.
  session().playAll([...ALBUM].reverse(), 'Album', 'playlists:9');
  assert.equal(toggled, 1);
  assert.equal(session().source?.name, '3.flac');
  usePlayerStore.setState({ togglePlay });
});

test('a song fills the window only when the one before it did', () => {
  session().playAll(ALBUM, 'Album', 'albums:1');
  assert.equal(filling(), false);
  useViewStore.getState().setPlayer(true);
  session().next();
  assert.equal(filling(), true);
  session().close();
  assert.equal(filling(), false);
});

test('a film always fills it', () => {
  session().openPath('D:\\Films\\Salt Road.mkv');
  assert.equal(filling(), true);
});
