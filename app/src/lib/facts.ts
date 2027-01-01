import type { MediaTrack, ProbeResult } from '../engine/types.ts';

const NAMES: Record<string, string> = {
  h264: 'H.264',
  mpeg2video: 'MPEG-2',
  mpeg1video: 'MPEG-1',
  mpeg4: 'MPEG-4',
  msmpeg4v3: 'DivX',
  prores: 'ProRes',
  theora: 'Theora',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  truehd: 'TrueHD',
  opus: 'Opus',
  vorbis: 'Vorbis',
};

const codecName = (codec: string): string =>
  NAMES[codec] ?? (codec.startsWith('pcm') ? 'PCM' : codec.toUpperCase());

/**
 * The line under a film's title: what the picture is, and how it is being
 * played. Only what the inspection found. Empty for a link, which is not
 * inspected.
 */
export function pictureFacts(
  tracks: readonly MediaTrack[],
  probe: Pick<ProbeResult, 'copyVideo' | 'copyAudio' | 'audioCopies'> | null,
  bits: number | null,
  /** Which sound is on. The inspection speaks for the first until told. */
  sound: string | null = null,
): string {
  const picture = tracks.find((track) => track.type === 'video');
  // `native` is what a browser says about a file nothing inspected.
  if (!picture || !probe || picture.codec === 'native') return '';
  const { width, height, codec } = picture;
  const copied = (sound !== null ? probe.audioCopies[sound] : undefined) ?? probe.copyAudio;
  const played = !probe.copyVideo
    ? 'converted'
    : copied
      ? 'played as is'
      : 'sound converted';
  return [
    width && height ? `${width} × ${height}` : '',
    `${codecName(codec)}${bits && bits > 8 ? ` ${bits}-bit` : ''}`,
    played,
  ]
    .filter(Boolean)
    .join(', ');
}

const LAYOUTS: Record<number, string> = { 1: 'Mono', 2: 'Stereo', 6: '5.1', 8: '7.1' };

/** "5.1, E-AC-3". */
export const soundFacts = ({ channels, codec }: MediaTrack): string =>
  [channels ? (LAYOUTS[channels] ?? `${channels} channels`) : '', codecName(codec)]
    .filter(Boolean)
    .join(', ');
