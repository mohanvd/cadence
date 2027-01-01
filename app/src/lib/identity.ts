/**
 * What makes two files the same file.
 *
 * Its whole path. The name alone was the old answer, and it meant every
 * "Episode 1.mkv" on a disk shared one resume position and one set of
 * bookmarks. Windows compares paths without regard to case or which way the
 * separators lean, so this does too.
 */
export function fileKey(source: {
  kind: string;
  name: string;
  path?: string;
  url?: string;
}): string {
  if (source.kind === 'path' && source.path) return pathKey(source.path);
  if (source.kind === 'url' && source.url) return source.url;
  return source.name;
}

export const pathKey = (path: string): string => path.replaceAll('/', '\\').toLowerCase();

const lastSeparator = (path: string): number =>
  Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));

/** The folder a path is in, without the trailing separator. */
export const folderOf = (path: string): string => path.slice(0, Math.max(lastSeparator(path), 0));

/** The last part of a path, whichever way its separators lean. */
export const nameOf = (path: string): string => path.slice(lastSeparator(path) + 1);

/** A file's name without its extension. */
export const stemOf = (path: string): string => {
  const name = nameOf(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
};

/** A folder in few words: all of it when it is near the top of its drive, else its name. */
export const shortFolder = (folder: string): string =>
  folder.split(/[\\/]/).filter(Boolean).length <= 2 ? folder : nameOf(folder);
