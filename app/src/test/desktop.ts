/** The shell, as far as playback can tell. See `page.ts`. */

export const shell = {
  /** What ffprobe says about a file, or null when it cannot read it. */
  probe: null as Record<string, unknown> | null,
  /** False in a broken install, where there is no FFmpeg to ask. */
  ffmpeg: true,
  there: true,
};

export const isDesktop = (): boolean => true;
export const probeMedia = async () => shell.probe;
export const mediaEndpoint = async () => (shell.ffmpeg ? { base: '', token: '' } : null);
export const fileIsThere = async () => shell.there;
export const toPlayableUrl = (path: string): string => path;
/** The address is the place asked for, which is all `fetch` needs to know. */
export const streamUrl = async (_path: string, { start = 0 } = {}): Promise<string> => String(start);
