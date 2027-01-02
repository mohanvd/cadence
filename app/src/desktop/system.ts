import { ask, on } from './core';

/** What Windows shows in the panel behind the volume keys. */
export interface NowPlaying {
  /** Empty when nothing is open. */
  title: string;
  subtitle: string;
  album: string;
  /** The music card has a place for an artist and an album; the film one does not. */
  music: boolean;
  playing: boolean;
  duration: number;
  position: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export const setNowPlaying = (playing: NowPlaying): Promise<null> =>
  ask('now_playing', null, { playing });

/** The sleeve on that panel, read from this song. Null for a film, which has none. */
export const setNowPlayingSleeve = (path: string | null): Promise<null> =>
  ask('now_playing_sleeve', null, { path });

/** The words on the clipboard, which a page may not read without asking in a bubble. */
export const clipboardText = (): Promise<string> => ask('clipboard_text', '');

/** The panel's own buttons, and the media keys. */
export const onNowPlaying = (handler: (action: string) => void): (() => void) =>
  on<string>('now-playing', handler);
