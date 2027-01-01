import { create } from 'zustand';

/** A sentence about something that just happened. It leaves by itself. */
export interface Notice {
  id: number;
  message: string;
}

const LASTS_MS = 3200;

interface NoticeState {
  notices: Notice[];
}

export const useNotices = create<NoticeState>(() => ({ notices: [] }));

let last = 0;

export function notify(message: string): void {
  const id = (last += 1);
  // The same sentence twice in a row is one sentence.
  useNotices.setState(({ notices }) => ({
    notices: [...notices.filter((notice) => notice.message !== message), { id, message }],
  }));
  window.setTimeout(() => {
    useNotices.setState(({ notices }) => ({ notices: notices.filter((n) => n.id !== id) }));
  }, LASTS_MS);
}

/** What to say about something that was thrown, from here or from the shell. */
export const reasonOf = (err: unknown): string => {
  const said = err instanceof Error ? err.message : String(err);
  return said ? said[0]!.toUpperCase() + said.slice(1) : 'Something went wrong.';
};
