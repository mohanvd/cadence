import { isDesktop } from '@/desktop';
import { isSoundOnly } from '@/lib/media';
import { MpvBackend } from './backends/MpvBackend';
import { NativeBackend } from './backends/NativeBackend';
import { StreamBackend } from './backends/StreamBackend';
import { probeSource, type ProbeOptions } from './probe';
import type { MediaSourceInput, PlaybackEngine, ProbeResult } from './types';

export interface EngineCreation {
  engine: PlaybackEngine;
  probe: ProbeResult;
}

export interface EngineOptions extends ProbeOptions {
  /** Leave libmpv out of it: the viewer said so, or it has just refused this film. */
  classic?: boolean;
}

/**
 * Whether libmpv should have the first try.
 *
 * Films on disk only. Music has no picture to put under the page, and a link is
 * something the browser opens for itself.
 */
function isFilm(source: MediaSourceInput, probe: ProbeResult): boolean {
  if (source.kind !== 'path' || !isDesktop()) return false;
  // A file that could not be inspected is taken at its name.
  if (probe.tracks.length === 0) return !isSoundOnly(source.name);
  return probe.tracks.some((track) => track.type === 'video');
}

/**
 * Inspect a source and build the backend that can play it.
 *
 * Inspection is best-effort. If it fails outright, on a damaged header or a
 * shell with no playback pipeline, the file still goes to the browser: it is
 * often more forgiving than FFmpeg about a broken container, and a real
 * playback error names the problem better than a pre-emptive refusal.
 */
export async function createEngine(
  source: MediaSourceInput,
  options: EngineOptions = {},
): Promise<EngineCreation> {
  let probe: ProbeResult;
  try {
    probe = await probeSource(source, options);
  } catch (err) {
    console.warn('[engine] inspection failed, trying the browser directly', err);
    probe = {
      container: '',
      tracks: [],
      durationHint: null,
      backend: 'native',
      reason: 'could not inspect the file; trying the browser directly',
      copyVideo: true,
      copyAudio: true,
      audioFallbacks: {},
      audioCopies: {},
    };
  }

  // `forceStream` is a question about the other two, asked once it is theirs.
  if (!options.classic && !options.forceStream && isFilm(source, probe)) {
    probe = {
      ...probe,
      backend: 'mpv',
      reason: 'libmpv plays films from the disk',
      // Nothing is converted on the way: it reads the file as it is.
      copyVideo: true,
      copyAudio: true,
      audioCopies: {},
    };
    return { engine: new MpvBackend(probe), probe };
  }

  return {
    engine: probe.backend === 'stream' ? new StreamBackend(probe) : new NativeBackend(probe),
    probe,
  };
}
