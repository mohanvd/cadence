/**
 * The shell's answers when the page runs in an ordinary browser.
 *
 * Development only, and an empty library: enough for every screen to draw
 * without a Windows build. Anything not listed is refused, as a real shell
 * would refuse a command it does not have.
 */
const ANSWERS: Record<string, unknown> = {
  library_index: { folders: [], kinds: {}, songs: [], videos: [] },
  library_scan: { songs: 0, videos: 0, changed: false, missing: [] },
  playlist_all: [],
  folder_playlist: [],
  subtitles_beside: [],
  media_font_names: [],
  media_endpoint: null,
  media_probe: null,
  music_tags: null,
  music_format: null,
  music_colour: null,
  media_levels: [],
  plays_all: {},
  take_launch_file: null,
  file_is_there: true,
  file_fingerprint: null,
  file_is_gone: false,
  now_playing: null,
  discord_presence: null,
  discord_status: null,
};

export function answer(command: string, _args: Record<string, unknown>): unknown {
  if (!(command in ANSWERS)) throw new Error(`${command} needs the desktop app.`);
  return structuredClone(ANSWERS[command]);
}
