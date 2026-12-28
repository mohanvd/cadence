import { create } from 'zustand';
import type { Update } from '@tauri-apps/plugin-updater';
import { isDesktop } from '@/desktop';

export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'error';

interface UpdateState {
  status: UpdateStatus;
  version: string;
  /** From 0 to 1, or null when the size is not known, which is not the same as 0. */
  progress: number | null;
  error: string;
  /** Look for a newer version and fetch it. */
  check: () => Promise<void>;
  /** Put the fetched version in place and start again in it. */
  install: () => Promise<void>;
}

/**
 * Updates: fetched quietly, installed when asked.
 *
 * A failure is kept where Settings can show it. A channel that has been dead
 * for months looks exactly like one with nothing to deliver otherwise.
 */
export const useUpdates = create<UpdateState>((set, get) => {
  let staged: Update | null = null;

  const fail = (what: string, err: unknown) => {
    console.warn(`${what}:`, err);
    set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
  };

  return {
    status: 'idle',
    version: '',
    progress: null,
    error: '',

    check: async () => {
      if (!isDesktop() || !['idle', 'error'].includes(get().status)) return;
      set({ status: 'checking', error: '' });
      try {
        const { check } = await import('@tauri-apps/plugin-updater');
        const update = await check();
        if (!update) {
          set({ status: 'idle' });
          return;
        }
        set({ status: 'downloading', version: update.version, progress: 0 });

        let done = 0;
        let total = 0;
        await update.download((event) => {
          if (event.event === 'Started') {
            total = event.data.contentLength ?? 0;
            if (total <= 0) set({ progress: null });
          } else if (event.event === 'Progress' && total > 0) {
            done += event.data.chunkLength;
            set({ progress: Math.min(1, done / total) });
          }
        });
        staged = update;
        set({ status: 'ready' });
      } catch (err) {
        fail('Update check failed', err);
      }
    },

    install: async () => {
      if (!staged) return;
      try {
        await staged.install();
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      } catch (err) {
        fail('Update install failed', err);
      }
    },
  };
});
