/**
 * What a file's name says it is.
 *
 * By extension on purpose: the question is asked about whole lists at once, and
 * opening every file to find out would cost a process each. These lists match
 * `files.rs` in the shell. A format missing here is a track treated as a film.
 */
export const VIDEO = [
  'mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'wmv', 'flv', 'ts', 'm2ts', 'mts', 'mpg', 'mpeg',
  '3gp', 'ogv',
] as const;

export const AUDIO = [
  'mp3', 'm4a', 'm4b', 'flac', 'wav', 'opus', 'ogg', 'oga', 'aac', 'wma', 'aiff', 'aif', 'ape',
  'wv', 'mka',
] as const;

/** What a subtitle file may be called. */
export const SUBTITLES = ['srt', 'vtt', 'ass', 'ssa', 'sup'] as const;

const extension = (name: string): string => /\.([^.\\/]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';

/** Whether this name belongs to a file that has no picture in it. */
export const isSoundOnly = (name: string): boolean =>
  (AUDIO as readonly string[]).includes(extension(name));

export const isSubtitle = (name: string): boolean =>
  (SUBTITLES as readonly string[]).includes(extension(name));
