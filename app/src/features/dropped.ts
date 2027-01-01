import { notify } from '@/store/noticeStore';
import { useSession } from '@/store/sessionStore';

/** What a subtitle file may be called. */
export const SUBTITLES = ['srt', 'vtt', 'ass', 'ssa'];

let film: ((path: string) => void) | null = null;

/** Be the film that a dropped subtitle file belongs to, until told otherwise. */
export function takeSubtitles(take: (path: string) => void): () => void {
  film = take;
  return () => {
    if (film === take) film = null;
  };
}

/** A file let go over the window: something to play, or subtitles for what is playing. */
export function dropped(path: string): void {
  if (!SUBTITLES.includes(path.split('.').pop()!.toLowerCase())) useSession.getState().openPath(path);
  else if (film) film(path);
  else notify('Open the film first, then drop its subtitles on it');
}
