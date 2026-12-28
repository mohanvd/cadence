import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask, isDesktop, on, until } from './core';

export const minimise = (): void => void (isDesktop() && getCurrentWindow().minimize());
export const toggleMaximise = (): void => void (isDesktop() && getCurrentWindow().toggleMaximize());
export const closeWindow = (): void => void (isDesktop() && getCurrentWindow().close());

/**
 * Offer Windows 11's Snap Layouts for this window.
 *
 * Nothing happens on Windows 10, which has none.
 */
export const showSnapLayouts = (): void => void (isDesktop() && ask('snap_layouts', null));

/** Move the window with the pointer that is down on it now. */
export const startDragging = (): void => void (isDesktop() && getCurrentWindow().startDragging());

/** Make the window the mini player, of this shape, or give it back its own size. */
export const setMiniWindow = (
  shape: { width: number; height: number; resizable: boolean } | null,
): void => void (isDesktop() && ask('mini_player', null, { shape }));

/** Follow whether the window is maximised, starting with now. */
export const onMaximised = (handler: (maximised: boolean) => void): (() => void) =>
  until(async () => {
    const win = getCurrentWindow();
    const tell = async () => handler(await win.isMaximized());
    await tell();
    return win.onResized(() => void tell());
  });

/**
 * Put the window itself in or out of fullscreen, in step with the page.
 *
 * The player fullscreens its own element, and in WebView2 that fills the
 * webview and no more: the window keeps its size and the taskbar stays up.
 */
export async function setWindowFullscreen(full: boolean): Promise<void> {
  if (!isDesktop()) return;
  try {
    const win = getCurrentWindow();
    if ((await win.isFullscreen()) !== full) await win.setFullscreen(full);
  } catch {
    // The page's own fullscreen still fills the window.
  }
}

/**
 * The file Terso was started with, once.
 *
 * Null on every later call, so reloading the page does not reopen a file that
 * has since been closed.
 */
export const takeLaunchFile = (): Promise<string | null> => ask('take_launch_file', null);

/** A file opened from Explorer while Terso was already running. */
export const onOpenFile = (handler: (path: string) => void): (() => void) =>
  on<string>('cadence://open-file', handler);

/**
 * Files dragged onto the window, as paths.
 *
 * The shell takes the drop before the page sees it. A page is only ever given
 * a `File`, which cannot say where it came from and cannot be opened tomorrow.
 */
export const onFileDrop = (handlers: {
  over: () => void;
  leave: () => void;
  drop: (paths: string[]) => void;
}): (() => void) =>
  until(() =>
    getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'enter' || payload.type === 'over') handlers.over();
      else {
        handlers.leave();
        if (payload.type === 'drop' && payload.paths.length > 0) handlers.drop(payload.paths);
      }
    }),
  );
