import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/**
 * The seam between the page and the shell.
 *
 * Everything the page asks of Windows goes through the functions here, so the
 * rest of the app never names a command or an event.
 */

/** Set by Tauri before any script runs, so it can be asked synchronously. */
export const isDesktop = (): boolean => '__TAURI_INTERNALS__' in window;

/** The dev server in an ordinary browser: a made-up library stands in for the shell. */
const previewing = import.meta.env.DEV && !isDesktop();

type Args = Record<string, unknown>;

/** Ask the shell for something. Rejects with a sentence worth showing. */
export async function call<T>(command: string, args: Args = {}): Promise<T> {
  if (previewing) {
    const { answer } = await import('./preview');
    return answer(command, args) as T;
  }
  return invoke<T>(command, args);
}

/** Ask for something that has a sensible answer when the shell has none. */
export async function ask<T>(command: string, fallback: T, args?: Args): Promise<T> {
  try {
    return (await call<T | null>(command, args)) ?? fallback;
  } catch (err) {
    console.warn(`${command}:`, err);
    return fallback;
  }
}

/**
 * Turn a promise of an unsubscribe into an unsubscribe.
 *
 * Tauri registers its listeners asynchronously, so a caller that has already
 * gone by the time one is registered has to be honoured afterwards.
 */
export function until(subscribing: () => Promise<() => void>): () => void {
  if (!isDesktop()) return () => {};
  let stop: (() => void) | null = null;
  let gone = false;
  void subscribing().then(
    (off) => {
      if (gone) off();
      else stop = off;
    },
    (err) => console.warn('Could not listen to the shell:', err),
  );
  return () => {
    gone = true;
    stop?.();
  };
}

/** Listen for an event from the shell. Returns a function that stops. */
export const on = <T>(event: string, handler: (payload: T) => void): (() => void) =>
  until(() => listen<T>(event, ({ payload }) => handler(payload)));
