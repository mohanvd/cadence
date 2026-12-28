/**
 * Format seconds as a timecode, omitting the hours field unless it is needed.
 *
 * `total` lets a whole timeline agree on width: when a video is over an hour,
 * even the early timestamps render as `0:05:03` so the text does not jump from
 * five characters to seven mid-playback.
 */
export function formatTime(seconds: number, total?: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;

  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;

  const showHours = hours > 0 || (total !== undefined && total >= 3600);

  if (showHours) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

/** Signed offset for seek feedback, e.g. `+10s`. */
export function formatOffset(seconds: number): string {
  const sign = seconds >= 0 ? '+' : '−';
  return `${sign}${Math.abs(Math.round(seconds))}s`;
}

export function formatFileSize(bytes: number): string {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

/**
 * The name a language tag should be shown under.
 *
 * Container metadata carries ISO 639-2 codes, so a subtitle menu built from it
 * reads `ara`, `eng`, `jpn`, accurate and useless to the person choosing.
 * `Intl.DisplayNames` holds the translations the browser already ships for its
 * own interface, which is a better list than any table kept here would be, and
 * it is asked in the viewer's own language rather than in English.
 *
 * The code itself is the fallback, for the tags it does not recognise. Showing
 * `mis` is worse than showing "Uncoded" and better than showing nothing.
 */
export function formatLanguage(tag: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * What to call a track in a menu.
 *
 * A file names its tracks in one of three ways and often in none: a title in
 * the metadata ("Signs & Songs", "Forced"), a language tag, or neither. The
 * title wins where both exist, because a rip that bothered to name a track
 * named it more precisely than its language does, but the language is kept
 * beside it, since "Full" and "Full" tell two tracks apart only when one of
 * them says English and the other Arabic.
 */
export function describeTrack(track: {
  label?: string;
  language?: string;
  codec?: string;
}): string {
  const language = track.language ? formatLanguage(track.language) : null;
  if (track.label && language && !track.label.toLowerCase().includes(language.toLowerCase())) {
    return `${track.label}, ${language}`;
  }
  return track.label ?? language ?? track.codec ?? 'Track';
}

export function formatSpeed(rate: number): string {
  const text = Number.isInteger(rate) ? String(rate) : String(rate).replace(/0+$/, '');
  return `${text}×`;
}

/**
 * A name put inside a sentence, so that Arabic in the one leaves the other alone.
 *
 * The marks are invisible, and do in plain text what `<bdi>` does in a page.
 */
export const apart = (name: string): string => `\u2068${name}\u2069`;

/** "1 track", "12 tracks". */
export const count = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** How long something lasts, in words: "48 min", "2 h 04 min". */
export function formatLength(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return seconds > 0 ? 'Under a minute' : '';
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  const hours = Math.floor(minutes / 60);
  return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
}

const ago = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "Yesterday", "3 days ago". Nothing finer than an hour. */
export function formatAgo(then: number, now = Date.now()): string {
  const hours = (now - then) / 3_600_000;
  if (hours < 1) return 'Just now';
  if (hours < 24) return ago.format(-Math.floor(hours), 'hour');
  const days = Math.floor(hours / 24);
  if (days < 7) return ago.format(-days, 'day');
  if (days < 30) return ago.format(-Math.floor(days / 7), 'week');
  if (days < 365) return ago.format(-Math.floor(days / 30), 'month');
  return ago.format(-Math.floor(days / 365), 'year');
}

/** What there is left to watch, at the speed it will be watched: "32 min left at 1.75×". */
export function timeLeft(duration: number, position: number, rate: number): string {
  if (duration <= 0) return '';
  const words = [formatLength((duration - position) / rate)];
  if (position > 0) words.push('left');
  if (rate !== 1) words.push(`at ${formatSpeed(rate)}`);
  return words.join(' ');
}
