import { listen } from '@tauri-apps/api/event';
import { ask, call } from './core';

/**
 * Films played by the shell, underneath the page.
 *
 * These are the only words there are for it. The shell turns each into what its
 * player understands, and nothing of that player's own can be said from here.
 */

export interface FilmOpening {
  path: string;
  /** Seconds. */
  start: number;
  /** Up to 1 is an ordinary volume, and past it is amplification. */
  gain: number;
  muted: boolean;
  rate: number;
  /** Of the picture, where it is known. They decide which graphics chip draws it. */
  width: number | null;
  height: number | null;
  transfer: string | null;
  look: FilmLook;
}

/** The page's own sliders. What they come to is the shell's affair. */
export interface FilmLook {
  fill: boolean;
  zoom: number;
  /** Hundredths of the picture's own size. */
  x: number;
  y: number;
  /** Percent, where 100 changes nothing. */
  brightness: number;
  contrast: number;
  saturation: number;
  /** Degrees. */
  hue: number;
  glow: boolean;
  hidden: boolean;
}

export type FilmOrder =
  | { do: 'play' }
  | { do: 'pause' }
  | { do: 'seek'; to: number }
  | { do: 'volume'; gain: number }
  | { do: 'mute'; muted: boolean }
  | { do: 'rate'; rate: number }
  /** By its number in the file, as ffprobe counts. Null switches the kind off. */
  | { do: 'track'; kind: 'audio' | 'subtitle'; stream: number | null }
  /** One gain for each band, in decibels. */
  | { do: 'equalizer'; bands: number[] }
  | ({ do: 'look' } & FilmLook)
  | { do: 'loop'; on: boolean }
  /** Ones that are drawn rather than read. The shell checks the file first. */
  | { do: 'subtitleFile'; path: string; encoding: string }
  | { do: 'subtitleView'; shown: boolean; delay: number; lift: number };

export interface FilmPlaying {
  paused: boolean;
  time: number;
  duration: number;
  buffered: number;
  /** Waiting for the disk. */
  waiting: boolean;
  ended: boolean;
  /** How many times opening or seeking has been answered, by a picture or a refusal. */
  arrivals: number;
  /** What is left of the window round the picture, in real pixels. */
  bars: FilmInsets;
}

export interface FilmTrack {
  stream: number;
  kind: 'video' | 'audio' | 'subtitle';
  codec: string;
  language: string | null;
  title: string | null;
  default: boolean;
  forced: boolean;
  channels: number | null;
  width: number | null;
  height: number | null;
}

export interface FilmSaid {
  session: number;
  playing: FilmPlaying | null;
  /** It was playing, and then could not go on. */
  failed: string | null;
}

/** How far the picture is from each edge of the window, in real pixels. */
export interface FilmInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Open a film, paused. Resolves once its first picture is up, and rejects when there is none. */
export const openFilm = (
  session: number,
  film: FilmOpening,
): Promise<{ playing: FilmPlaying; tracks: FilmTrack[] }> => call('film_open', { session, film });

export const orderFilm = (session: number, order: FilmOrder): void =>
  void ask('film_order', null, { session, order });

/** Save the picture that is showing. The shell chooses where, and what to call it. */
export const captureFilm = (session: number): Promise<void> => call('film_capture', { session });

export const placeFilm = (insets: FilmInsets): void => void ask('film_place', null, { insets });

export const closeFilm = (session: number): void => void ask('film_close', null, { session });

/** Resolves once it is listening, so a film opened after that is heard from its start. */
export const hearFilm = (handler: (said: FilmSaid) => void): Promise<() => void> =>
  listen<FilmSaid>('cadence://film', ({ payload }) => handler(payload));
