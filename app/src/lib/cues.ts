/** Anything that is on the screen from one time to another. */
export interface Timed {
  startTime: number;
  endTime: number;
}

/** What is showing at a time, in the order a browser stacks it. */
export const cuesAt = <T extends Timed>(cues: readonly T[], at: number): T[] =>
  cues
    .filter((cue) => cue.startTime <= at && at < cue.endTime)
    .sort((a, b) => a.startTime - b.startTime || b.endTime - a.endTime);

/** The next time something appears or goes, or null when nothing will. */
export function nextChange(cues: readonly Timed[], at: number): number | null {
  let next = Infinity;
  for (const { startTime, endTime } of cues) {
    if (startTime > at && startTime < next) next = startTime;
    if (endTime > at && endTime < next) next = endTime;
  }
  return next === Infinity ? null : next;
}

/**
 * Read a WebVTT document.
 *
 * The browser does it, for an element that plays nothing and is never on the
 * page. Its parser is the one that knows the format, and the cues it makes know
 * how to become text without letting a file put anything else on the screen.
 */
export function readCues(vtt: string): Promise<VTTCue[]> {
  const url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
  return new Promise<VTTCue[]>((resolve, reject) => {
    const video = document.createElement('video');
    const element = document.createElement('track');
    element.addEventListener('load', () => resolve(Array.from(element.track.cues ?? []) as VTTCue[]));
    element.addEventListener('error', () => reject(new Error('Those subtitles could not be read')));
    element.src = url;
    video.append(element);
    // Until it is wanted, it is not read.
    element.track.mode = 'hidden';
  }).finally(() => URL.revokeObjectURL(url));
}
