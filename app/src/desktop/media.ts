import { convertFileSrc } from '@tauri-apps/api/core';
import { useSyncExternalStore } from 'react';
import type { Chapter } from '@/lib/chapters';
import type { PictureCue, PictureTrack, SubtitleScript } from '@/hooks';
import { ask, call } from './core';

/** The shell's own server, and the token that lets this page in. */
interface Endpoint {
  base: string;
  token: string;
}

let endpoint: Endpoint | null = null;
let asking: Promise<Endpoint | null> | null = null;
const waiting = new Set<() => void>();

/**
 * Where FFmpeg's output is served from.
 *
 * Null from a broken install, and then the player hands files straight to the
 * media element, which still covers MP4 and WebM. An answer is kept; a failure
 * is not, or one unlucky question at startup would last until the next launch.
 */
export async function mediaEndpoint(): Promise<Endpoint | null> {
  if (endpoint) return endpoint;
  asking ??= ask<Endpoint | null>('media_endpoint', null).then((found) => {
    asking = null;
    endpoint = found;
    if (found) for (const tell of waiting) tell();
    return found;
  });
  return asking;
}

type Params = Record<string, string | number | undefined>;

function at(from: Endpoint, route: string, params: Params): string {
  const query = new URLSearchParams({ token: from.token });
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return `${from.base}/${route}?${query}`;
}

async function address(route: string, params: Params): Promise<string | null> {
  const from = await mediaEndpoint();
  return from && at(from, route, params);
}

const subscribe = (tell: () => void) => {
  waiting.add(tell);
  return () => waiting.delete(tell);
};

/**
 * The address of a picture, ready on the first render once the shell has
 * answered. A list scrolled quickly mounts hundreds of these, and each one
 * waiting on a promise of its own is a flash of empty tiles.
 */
function usePicture(route: string, params: Params | null): string | null {
  const from = useSyncExternalStore(subscribe, () => endpoint);
  if (!from) void mediaEndpoint();
  return from && params ? at(from, route, params) : null;
}

/** A track's sleeve. `version` changes when the file does, so an edit is seen. */
export const useArtworkUrl = (path: string | null, width: number, version = 0): string | null =>
  usePicture('artwork', path ? { path, w: width, v: version } : null);

/** A still from a film, kept on disk by the shell so it is only made once. */
export const useStillUrl = (
  path: string | null,
  { at: second, width, version = 0 }: { at: number; width: number; version?: number },
): string | null =>
  usePicture('frame', path ? { path, t: second.toFixed(1), w: width, keep: 1, v: version } : null);

/** One frame, for the strip above the timeline. */
export const frameUrl = (
  path: string,
  { at: second, width }: { at?: number; width?: number } = {},
): Promise<string | null> => address('frame', { path, t: second?.toFixed(3), w: width });

/**
 * The address that streams a file as fragmented MP4 from `start` seconds.
 *
 * A seek is a new address: the stream is made as it is asked for, and has no
 * length to seek within. `copyVideo` and `copyAudio` are the page's veto. The
 * shell knows what can be lifted out untouched; only the page knows what this
 * webview will then decode.
 */
export const streamUrl = (
  path: string,
  {
    start = 0,
    audio,
    copyVideo = true,
    copyAudio = true,
  }: { start?: number; audio?: number | undefined; copyVideo?: boolean; copyAudio?: boolean } = {},
): Promise<string | null> =>
  address('stream', {
    path,
    t: start > 0 ? start.toFixed(3) : undefined,
    audio,
    copyv: copyVideo ? undefined : 0,
    copya: copyAudio ? undefined : 0,
  });

/** A path as an address the media element can read in ranges, from disk. */
export const toPlayableUrl = (path: string): string => convertFileSrc(path);

/** Everything FFmpeg can read about a file, shaped like `ffprobe -show_streams`. */
export const probeMedia = (path: string): Promise<Record<string, unknown> | null> =>
  ask<Record<string, unknown> | null>('media_probe', null, { path });

/** How loud a file is from beginning to end, as numbers up to 255. Empty when it cannot be heard. */
export const mediaLevels = (path: string): Promise<number[]> => ask('media_levels', [], { path });

export interface FilmFacts {
  /** Bits to each colour of the picture. */
  bits: number | null;
  chapters: Chapter[];
}

/** What a film says about itself that playback has no use for. */
export const filmFacts = (path: string): Promise<FilmFacts> =>
  ask('media_facts', { bits: null, chapters: [] }, { path });

/* The three kinds of subtitle a file can carry. Each rejects with a reason
   instead of answering with nothing: an empty track, a picture where words were
   asked for and a file that moved all look like "no subtitles" otherwise. */

/** Words, as WebVTT. */
export const subtitleTrack = (path: string, index: number): Promise<string> =>
  call('media_subtitle', { path, index });

/** A script, as it stands, with the fonts it asks for. */
export async function scriptSubtitleTrack(path: string, index: number): Promise<SubtitleScript> {
  const { script, fonts } = await call<{ script: string; fonts: number[] }>('media_script', {
    path,
    index,
  });
  const from = await mediaEndpoint();
  return {
    text: script,
    fonts: from ? fonts.map((attachment) => at(from, 'attachment', { path, index: attachment })) : [],
    installed: await installedFonts(),
  };
}

/** Pictures: when and where each goes, with an address to fetch it from as it comes due. */
export async function pictureSubtitleTrack(path: string, index: number): Promise<PictureTrack> {
  const track = await call<{ width: number; height: number; cues: Omit<PictureCue, 'url'>[] }>(
    'media_pictures',
    { path, index },
  );
  const from = await mediaEndpoint();
  if (!from) throw new Error('Playback support is missing from this install.');
  return {
    width: track.width,
    height: track.height,
    cues: track.cues.map((cue, number) => ({
      ...cue,
      url: at(from, 'subtitle-image', { path, index, cue: number }),
    })),
  };
}

let fonts: Promise<Record<string, string>> | null = null;

/**
 * Every font on this machine, by name, with where to fetch it.
 *
 * A subtitle script names the faces it wants and assumes they are installed. A
 * page may not read the machine's fonts without asking permission first; the
 * shell may, so it lists them and the renderer fetches the two or three it needs.
 */
export function installedFonts(): Promise<Record<string, string>> {
  fonts ??= (async () => {
    const [from, names] = await Promise.all([
      mediaEndpoint(),
      ask<string[]>('media_font_names', []),
    ]);
    if (!from) {
      fonts = null;
      return {};
    }
    return Object.fromEntries(names.map((name) => [name, at(from, 'font', { name })]));
  })();
  return fonts;
}
