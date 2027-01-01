import { isDesktop, mediaEndpoint, probeMedia } from '@/desktop';
import {
  canPlayNatively,
  containerCodecString,
  extensionOf,
  mediaSourceAccepts,
  mseCodecString,
  nativeMimeForExtension,
  toCodecString,
} from './capabilities';
import { decodes } from './decoding';
import type { BackendKind, MediaSourceInput, MediaTrack, ProbeResult } from './types';

/**
 * Decide how a source should be played.
 *
 * Two answers, cheapest first:
 *
 *   1. `native`: the browser demuxes and decodes it on its own. No second
 *      process, no repackaging, hardware decode. Most MP4 lands here.
 *   2. `stream`: FFmpeg opens the file and hands the browser fragmented MP4.
 *      Everything else lands here, which is the point: the container stops
 *      being the thing that decides whether a file plays.
 *
 * Inspection is FFmpeg's too. It used to be libav compiled to WebAssembly,
 * reading the file through a Blob, which meant a four gigabyte film was read
 * into memory to find out what was in it.
 */

/** What ffprobe reports for one stream. Only the fields Terso reads. */
export interface ProbeStream {
  index?: number;
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  channels?: number;
  sample_rate?: string;
  width?: number;
  height?: number;
  color_transfer?: string;
  disposition?: Record<string, number>;
  tags?: Record<string, string>;
}

interface ProbePayload {
  streams?: ProbeStream[];
  format?: { format_name?: string; duration?: string };
  /** Added by the shell: what it intends to do with the streams. */
  cadence?: {
    copyVideo?: boolean;
    copyAudio?: boolean;
    subtitles?: number[];
    pictures?: number[];
    scripts?: number[];
    audioFallbacks?: Record<string, string>;
    audioCopies?: Record<string, boolean>;
  };
}

interface Route {
  backend: BackendKind;
  copyVideo: boolean;
  copyAudio: boolean;
}

/**
 * Reconcile three opinions about a file into one route.
 *
 * The shell says which streams it can lift out of the container untouched. The
 * browser says which it will accept. And `decoding` says which it has actually
 * been seen to decode on this machine, which is the only one of the three ever
 * tested against a real file.
 *
 * They disagree more often than they sound like they would. This webview
 * reports HEVC as playable and then refuses an HEVC file outright; it plays
 * MP3 from disk and refuses the same audio through Media Source. Asking one of
 * the three and believing it is how a file ends up at a decoder that has no
 * use for it.
 */
function route(
  source: MediaSourceInput,
  tracks: readonly MediaTrack[],
  shellCopyVideo: boolean,
  shellCopyAudio: boolean,
  audioFallback: string,
): Route {
  const video = tracks.find((track) => track.type === 'video');
  const audio = tracks.find((track) => track.type === 'audio');
  const trusted = decodes(video?.codec) && decodes(audio?.codec);

  /* A plain element, if the browser demuxes this container *and* takes what is
     inside it. The container alone was the old test, and it is the one that
     sent an HEVC MP4 to an element that could not decode it. */
  const containerMime = nativeMimeForExtension(extensionOf(source.name));
  const nativeMime = containerMime && containerCodecString(containerMime, tracks);
  if (trusted && shellCopyVideo && shellCopyAudio && nativeMime && canPlayNatively(nativeMime)) {
    return { backend: 'native', copyVideo: true, copyAudio: true };
  }

  /* Otherwise FFmpeg, copying whatever Media Source will take and converting
     the rest. What is tested here is the exact string the stream backend will
     declare, so the answer and the declaration cannot drift apart. */
  const accepts = (copyVideo: boolean, copyAudio: boolean): boolean =>
    (!copyVideo || decodes(video?.codec)) &&
    (!copyAudio || decodes(audio?.codec)) &&
    mediaSourceAccepts(mseCodecString(tracks, { copyVideo, copyAudio, audioFallback }));

  // Cheapest first, and converting video is by far the more expensive of the
  // two, so audio is given up before it.
  const candidates: [boolean, boolean][] = [
    [shellCopyVideo, shellCopyAudio],
    [shellCopyVideo, false],
    [false, shellCopyAudio],
    [false, false],
  ];
  for (const [copyVideo, copyAudio] of candidates) {
    if (accepts(copyVideo, copyAudio)) return { backend: 'stream', copyVideo, copyAudio };
  }

  // Nothing was accepted, which should not happen for H.264 and AAC. Converting
  // both is the honest last try, and it fails loudly rather than silently.
  return { backend: 'stream', copyVideo: false, copyAudio: false };
}

/**
 * Whether this "video" stream is really a record sleeve.
 *
 * ffprobe files cover art under `codec_type: video`, because in the container
 * that is what it is: one mjpeg or png frame, marked `attached_pic`. Reading it
 * as the file's picture is how an album becomes a film, a track list that
 * reports a video codec, a route that decides the codec needs converting, and a
 * black rectangle where the sleeve should have been.
 */
export function isCoverArt(stream: ProbeStream): boolean {
  return stream.codec_type === 'video' && stream.disposition?.attached_pic === 1;
}

function trackFrom(
  stream: ProbeStream,
  playable: boolean,
  kind: { pictures?: boolean; script?: boolean } = {},
): MediaTrack | null {
  const type = stream.codec_type;
  if (type !== 'video' && type !== 'audio' && type !== 'subtitle') return null;
  if (isCoverArt(stream)) return null;

  const tags = stream.tags ?? {};
  const sampleRate = stream.sample_rate ? Number(stream.sample_rate) : undefined;

  return {
    id: String(stream.index ?? 0),
    type,
    codec: stream.codec_name ?? 'unknown',
    language: tags.language && tags.language !== 'und' ? tags.language : undefined,
    label: tags.title || undefined,
    default: stream.disposition?.default === 1,
    forced: stream.disposition?.forced === 1,
    hearingImpaired: stream.disposition?.hearing_impaired === 1,
    playable,
    pictures: kind.pictures || undefined,
    script: kind.script || undefined,
    channels: stream.channels,
    sampleRate: Number.isFinite(sampleRate) ? sampleRate : undefined,
    width: stream.width,
    height: stream.height,
    transfer: stream.color_transfer,
  };
}

export interface ProbeOptions {
  /**
   * Inspect a link with FFmpeg and play it through FFmpeg, rather than handing
   * it to the browser.
   *
   * Off by default, and deliberately: a link the browser can open is opened
   * faster, seeks by byte range, and costs no second process. This is what the
   * player falls back to once the browser has already refused it, at which
   * point a round trip to ffprobe is no longer the expensive option.
   */
  forceStream?: boolean;
}

/**
 * Inspect a source and say how to play it.
 *
 * FFmpeg opens paths and URLs alike, so both can be inspected. A `File` cannot:
 * it is a handle inside the page with no name on disk, and it goes to the
 * browser as-is because that is the only thing it can go to.
 */
export async function probeSource(
  source: MediaSourceInput,
  { forceStream = false }: ProbeOptions = {},
): Promise<ProbeResult> {
  const target =
    source.kind === 'path' ? source.path : forceStream && source.kind === 'url' ? source.url : null;

  if (target === null || !isDesktop()) {
    return {
      container: extensionOf(source.name),
      tracks: [],
      durationHint: null,
      backend: 'native',
      reason: 'handed straight to the browser',
      copyVideo: true,
      copyAudio: true,
      audioFallbacks: {},
      audioCopies: {},
    };
  }

  const payload = (await probeMedia(target)) as ProbePayload | null;

  /* Inspection failing is not a reason to refuse the file. FFmpeg is often
     stricter than the browser about a damaged header, and a real playback
     error names the problem better than a pre-emptive apology does. */
  if (!payload?.streams?.length) {
    return {
      container: extensionOf(source.name),
      tracks: [],
      durationHint: null,
      backend: 'native',
      reason: 'could not inspect the file; trying the browser directly',
      copyVideo: true,
      copyAudio: true,
      audioFallbacks: {},
      audioCopies: {},
      unreadable: source.kind === 'path' && (await mediaEndpoint()) !== null,
    };
  }

  const container = payload.format?.format_name ?? extensionOf(source.name);
  const duration = Number(payload.format?.duration);
  const copyVideo = payload.cadence?.copyVideo ?? true;
  const copyAudio = payload.cadence?.copyAudio ?? true;
  const audioFallbacks = payload.cadence?.audioFallbacks ?? {};
  const shellCopies = payload.cadence?.audioCopies ?? {};

  /* Subtitle streams are listed, and they are the one kind that can be listed
     unplayable. Nothing subtitled reaches the browser through the fragments,
     the muxer carries picture and sound and drops the rest, so a track shown
     here is a promise that FFmpeg will be asked for it separately when it is
     chosen. The shell says which of them it can keep that promise for, in
     three lists: plain words, a script, and pictures. All three play. They are
     kept apart because each arrives by its own route and is drawn its own way.

     What is in none of the three is a format nobody has written the reader for
     yet, DVD subtitles, today. Those appear greyed rather than not at all,
     because a rip whose only subtitles cannot be shown should say so rather
     than look like a film nobody subtitled. */
  const extractable = new Set(payload.cadence?.subtitles ?? []);
  const drawn = new Set(payload.cadence?.pictures ?? []);
  const scripted = new Set(payload.cadence?.scripts ?? []);
  const tracks = payload.streams
    .map((stream) => {
      if (stream.codec_type !== 'subtitle') return trackFrom(stream, true);
      const index = stream.index ?? -1;
      const kind = { pictures: drawn.has(index), script: scripted.has(index) };
      const playable = kind.pictures || kind.script || extractable.has(index);
      return trackFrom(stream, playable, kind);
    })
    .filter((track): track is MediaTrack => track !== null);

  /* The track the muxer will take unless told otherwise: the first audio
     stream. Choosing another one is a decision made later, by the backend,
     which reads the same map by the index it chose. */
  const first = tracks.find((track) => track.type === 'audio');
  const chosen = route(source, tracks, copyVideo, copyAudio, fallbackFor(audioFallbacks, first?.id));
  // Asked for only after the browser has refused this source once, so letting
  // the route send it back there would be repeating a failure.
  const backend = forceStream ? 'stream' : chosen.backend;

  /* The same question for every other audio track, answered now while the
     whole file is in hand. The backend only looks the answer up. */
  const audioCopies: Record<string, boolean> = {};
  for (const track of tracks) {
    if (track.type !== 'audio') continue;
    audioCopies[track.id] =
      (shellCopies[track.id] ?? copyAudio) &&
      decodes(track.codec) &&
      mediaSourceAccepts(
        mseCodecString(tracks, {
          copyVideo: chosen.copyVideo,
          copyAudio: true,
          audioId: track.id,
        }),
      );
  }

  return {
    container,
    tracks,
    durationHint: Number.isFinite(duration) && duration > 0 ? duration : null,
    backend,
    reason: describe(backend, chosen.copyVideo, chosen.copyAudio),
    copyVideo: chosen.copyVideo,
    copyAudio: chosen.copyAudio,
    audioFallbacks,
    audioCopies,
  };
}

/**
 * The RFC 6381 spelling of what a converted track will arrive as.
 *
 * The shell names its own encoder's output, `aac`, `flac`, and this turns
 * that into the word Media Source understands. AAC when the shell has said
 * nothing, which is what every version before the map existed produced.
 */
export function fallbackFor(
  fallbacks: Record<string, string>,
  index: string | undefined,
): string {
  const named = index === undefined ? undefined : fallbacks[index];
  return (named && toCodecString(named)) || 'mp4a.40.2';
}

function describe(backend: string, copyVideo: boolean, copyAudio: boolean): string {
  if (backend === 'native') return 'the browser opens this container itself';
  if (copyVideo && copyAudio) return 'repackaged; both streams copied untouched';
  if (copyVideo) return 'repackaged; the audio codec cannot reach a browser';
  if (copyAudio) return 'the video codec cannot reach a browser';
  return 'both streams are being converted';
}
