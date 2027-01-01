import * as React from 'react';
import type { BookmarkRecord, BookmarksApi } from '@/hooks';
import { fileFingerprint, fileIsGone } from '@/desktop';
import { movedHere } from '@/lib/fingerprint';
import { adoptable } from '@/store/adopted';
import { formatTime } from '@/lib/format';
import { openDB } from '@/utils/db';

const STORE = 'bookmarks';

const byTime = (a: BookmarkRecord, b: BookmarkRecord) => a.time - b.time;

/**
 * Do something with the stored bookmarks, or answer with the fallback.
 *
 * The database can be missing, full or blocked. None of that may stop a film.
 */
async function within<T>(
  mode: IDBTransactionMode,
  fallback: T,
  work: (store: IDBObjectStore, answer: (value: T) => void) => void,
): Promise<T> {
  const db: IDBDatabase | null = await openDB();
  if (!db) return fallback;
  try {
    return await new Promise<T>((resolve) => {
      let value = fallback;
      const deal = db.transaction(STORE, mode);
      deal.oncomplete = () => resolve(value);
      deal.onerror = deal.onabort = () => resolve(fallback);
      work(deal.objectStore(STORE), (found) => (value = found));
    });
  } catch {
    return fallback;
  } finally {
    db.close();
  }
}

const readFor = (key: string): Promise<BookmarkRecord[]> =>
  within<BookmarkRecord[]>('readonly', [], (store, answer) => {
    const request = store.index('videoKey').getAll(key);
    request.onsuccess = () => answer((request.result as BookmarkRecord[]).sort(byTime));
  });

const readAll = (): Promise<BookmarkRecord[]> =>
  within<BookmarkRecord[]>('readonly', [], (store, answer) => {
    const request = store.getAll();
    request.onsuccess = () => answer(request.result as BookmarkRecord[]);
  });

const put = (bookmarks: readonly BookmarkRecord[]): Promise<boolean> =>
  within('readwrite', false, (store, answer) => {
    for (const bookmark of bookmarks) store.put(bookmark);
    answer(true);
  });

/**
 * A file's bookmarks, with any an older version kept under its bare name.
 *
 * Those are copied, not moved. Another file may have the same name, and nothing
 * says which of the two they were made in.
 */
async function load(key: string, name: string): Promise<BookmarkRecord[]> {
  const own = await readFor(key);
  if (key === name) return own;
  const old = await readFor(name);
  if (old.length === 0 || !adoptable('bookmarks', name)) return own;
  const copies = old.map((mark) => ({ ...mark, id: crypto.randomUUID(), videoKey: key }));
  await put(copies);
  return [...own, ...copies].sort(byTime);
}

/** The bookmarks of a file that used to be somewhere else, now under this path. */
async function takeOver(key: string, path: string, fingerprint: string): Promise<BookmarkRecord[]> {
  const all = await readAll();
  const from = await movedHere(all, path, fingerprint, fileIsGone);
  if (!from) return [];
  const taken = all
    .filter((mark) => mark.videoKey === from.videoKey)
    .map((mark) => ({ ...mark, videoKey: key, path, fingerprint }));
  return (await put(taken)) ? taken.sort(byTime) : [];
}

/**
 * Moments somebody marked in a file, each with a note that may be empty.
 *
 * `path` is null for a file that is not on a disk, and cannot move.
 */
export function useBookmarks(key: string, name: string, path: string | null): BookmarksApi {
  const [bookmarks, setBookmarks] = React.useState<BookmarkRecord[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);

  /** Which file this is, once that has been read. */
  const file = React.useRef<Pick<BookmarkRecord, 'path' | 'fingerprint'>>({});

  /** The file on screen now. A note can be kept on the way out of another. */
  const open = React.useRef(key);

  React.useEffect(() => {
    let live = true;
    open.current = key;
    file.current = {};
    setBookmarks([]);
    setIsLoading(true);
    void (async () => {
      const found = await load(key, name);
      if (!live) return;
      setBookmarks(found);
      setIsLoading(false);

      // Shown first and identified after. The disk may take its time.
      const fingerprint = path && (await fileFingerprint(path));
      if (!live || !path || !fingerprint) return;
      const which = { path, fingerprint };
      file.current = which;
      const own = await readFor(key);
      if (own.length > 0) {
        if (own.some((mark) => mark.fingerprint !== fingerprint)) {
          await put(own.map((mark) => ({ ...mark, ...which })));
        }
        return;
      }
      const taken = await takeOver(key, path, fingerprint);
      if (live && taken.length > 0) setBookmarks((now) => [...now, ...taken].sort(byTime));
    })();
    return () => {
      live = false;
    };
  }, [key, name, path]);

  const add = React.useCallback(
    async (time: number, note = '') => {
      const made: BookmarkRecord = {
        id: crypto.randomUUID(),
        videoKey: key,
        time,
        note,
        createdAt: Date.now(),
        ...(open.current === key && file.current),
      };
      if (!(await put([made]))) return null;
      if (open.current === key) setBookmarks((now) => [...now, made].sort(byTime));
      return made;
    },
    [key],
  );

  const remove = React.useCallback(async (id: string) => {
    const gone = await within('readwrite', false, (store, answer) => {
      store.delete(id);
      answer(true);
    });
    if (gone) setBookmarks((now) => now.filter((mark) => mark.id !== id));
  }, []);

  const updateNote = React.useCallback(
    async (id: string, note: string) => {
      const mark = bookmarks.find((entry) => entry.id === id);
      if (!mark || !(await put([{ ...mark, note }]))) return;
      setBookmarks((now) => now.map((entry) => (entry.id === id ? { ...entry, note } : entry)));
    },
    [bookmarks],
  );

  /** Every bookmark as a line of text, to paste somewhere else. */
  const asText = React.useCallback(
    () =>
      bookmarks
        .map(({ time, note }) => (note ? `${formatTime(time)}  ${note}` : formatTime(time)))
        .join('\n'),
    [bookmarks],
  );

  return { bookmarks, isLoading, add, remove, updateNote, asText };
}
