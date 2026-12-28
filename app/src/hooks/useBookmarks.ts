import * as React from 'react';
import type { BookmarkRecord, BookmarksApi } from '@/hooks';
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

/** Moments somebody marked in a file, each with a note that may be empty. */
export function useBookmarks(key: string, name: string): BookmarksApi {
  const [bookmarks, setBookmarks] = React.useState<BookmarkRecord[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    let live = true;
    setBookmarks([]);
    setIsLoading(true);
    void load(key, name).then((found) => {
      if (!live) return;
      setBookmarks(found);
      setIsLoading(false);
    });
    return () => {
      live = false;
    };
  }, [key, name]);

  const add = React.useCallback(
    async (time: number, note = '') => {
      const made = { id: crypto.randomUUID(), videoKey: key, time, note, createdAt: Date.now() };
      if (!(await put([made]))) return null;
      setBookmarks((now) => [...now, made].sort(byTime));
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
