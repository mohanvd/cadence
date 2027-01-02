import { open } from '@tauri-apps/plugin-dialog';
import { AUDIO, SUBTITLES, VIDEO } from '@/lib/media';
import { ask, call, isDesktop } from './core';

const single = (picked: string | string[] | null): string | null =>
  typeof picked === 'string' ? picked : null;

/** Ask for a file to play. Everything first; the narrower groups are below it. */
export const pickMediaFile = async (): Promise<string | null> =>
  isDesktop()
    ? single(
        await open({
          filters: [
            { name: 'Films and music', extensions: [...VIDEO, ...AUDIO] },
            { name: 'Films', extensions: [...VIDEO] },
            { name: 'Music', extensions: [...AUDIO] },
          ],
        }),
      )
    : null;

export const pickSubtitleFile = async (): Promise<string | null> =>
  isDesktop()
    ? single(await open({ filters: [{ name: 'Subtitles', extensions: [...SUBTITLES] }] }))
    : null;

export const pickFolder = async (): Promise<string | null> =>
  isDesktop() ? single(await open({ directory: true })) : null;

export const pickPicture = (): Promise<string | null> => ask('pick_picture', null);
export const pickPlaylist = (): Promise<string | null> => ask('pick_playlist', null);
export const pickPlaylistTarget = (name: string): Promise<string | null> =>
  ask('pick_playlist_target', null, { name });

/**
 * Every playable file beside this one, in the order they should play.
 *
 * The folder is the playlist: a season is already arranged on disk.
 */
export const folderPlaylist = (path: string): Promise<string[]> =>
  ask<string[]>('folder_playlist', [], { path });

/** The subtitle files beside a film that are named after it. */
export const subtitlesBeside = (path: string): Promise<string[]> =>
  ask<string[]>('subtitles_beside', [], { path });

/**
 * Whether a file is still where it was.
 *
 * True when there is no way to find out: "it has been deleted" is a strong
 * claim, and a wrong one sends somebody looking for a file that never moved.
 */
export const fileIsThere = (path: string): Promise<boolean> => ask('file_is_there', true, { path });

/** What says this is the same file under another name. Null when it could not be read. */
export const fileFingerprint = (path: string): Promise<string | null> =>
  ask<string | null>('file_fingerprint', null, { path });

/** Whether a file was deleted or moved. False when its drive is not there to ask. */
export const fileIsGone = (path: string): Promise<boolean> => ask('file_is_gone', false, { path });

/** Open terso.mohanadtarek.com in the person's own browser. */
export const openSite = (): Promise<void> => ask('open_site', undefined);

/** Show a file in Explorer, selected. False when it is no longer there. */
export async function revealFile(path: string): Promise<boolean> {
  try {
    await call('reveal', { path });
    return true;
  } catch {
    return false;
  }
}
