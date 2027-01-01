//! Terso's shell: the window, the files on disk and the decoder behind it.
//!
//! What the page may ask for is in `commands`; the rest is what answers.

use std::path::Path;
use std::sync::Mutex;

use tauri::{Emitter, Manager};

mod commands;
#[cfg(desktop)]
mod discord;
mod facts;
mod files;
#[cfg(windows)]
mod film;
mod fingerprint;
mod fonts;
mod library;
mod measured;
mod media;
#[cfg(desktop)]
mod mini;
#[cfg(windows)]
mod nowplaying;
mod pgs;
mod pictures;
mod playlists;
mod plays;
#[cfg(windows)]
mod snap;
mod store;
mod tags;

use commands::media::{MediaState, Pipeline};

/// The file Terso was last asked to open and has not opened yet, if any.
///
/// Double-clicking a video, or "Open with → Terso", starts a process with the
/// path as a plain argv entry. That can happen before the page exists, or while
/// it is loading, and Tauri drops an event nobody is listening for. So the path
/// waits here and the page collects it. Only the last one is kept: of several
/// files opened before the page is ready, that is the one wanted.
struct PendingOpen(Mutex<Option<String>>);

impl PendingOpen {
    fn leave(&self, path: String) {
        if let Ok(mut waiting) = self.0.lock() {
            *waiting = Some(path);
        }
    }

    /// Taking rather than cloning matters: a reload of the webview must not
    /// re-open the file the user has since navigated away from.
    fn take(&self) -> Option<String> {
        self.0.lock().ok()?.take()
    }
}

/// Hand the waiting file to the page, exactly once.
#[tauri::command]
fn take_launch_file(state: tauri::State<'_, PendingOpen>) -> Option<String> {
    state.take()
}

/// Pick the file path out of a process argv.
///
/// argv[0] is the executable. Anything beginning with `-` is a flag, and
/// WebView2 and Tauri both pass their own through in development, so the file is the
/// first bare argument after the program name.
///
/// `cwd` is the folder the command was typed in. A relative path means nothing
/// without it, and a running copy was started somewhere else.
fn file_from_args(args: &[String], cwd: &Path) -> Option<String> {
    let file = args.iter().skip(1).find(|a| !a.starts_with('-'))?;
    if file.contains("://") || Path::new(file).is_absolute() {
        return Some(file.clone());
    }
    let joined = cwd.join(file);
    // Without the `..`, because a file's place is kept under its path.
    let whole = std::path::absolute(&joined).unwrap_or(joined);
    Some(whole.to_string_lossy().into_owned())
}

/// Tell Windows which application this process is.
///
/// Without it the "Now Playing" panel, the one the volume keys and a headset
/// button reach, says "Unknown app" over the title of the film. The panel is
/// drawn by Windows from whatever is playing audio, and what is playing audio
/// is the webview: a process called `msedgewebview2.exe`, which Windows has
/// never heard of and cannot name.
///
/// This is the string the installer already writes onto the Start menu
/// shortcut, which is what Windows looks the name and icon up from. It has to
/// be set before the webview exists, because a child process takes the
/// identity its parent had when it was started.
#[cfg(windows)]
fn name_this_program() {
    // The same string as `identifier` in tauri.conf.json, which is what the
    // installer puts on the shortcut. They have to agree or Windows finds
    // nothing to look up.
    let id: Vec<u16> = "dev.auva.cadence".encode_utf16().chain(Some(0)).collect();
    // Safety: the pointer is to a nul-terminated buffer that outlives the call,
    // and the function copies what it is given.
    unsafe {
        let _ = windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(id.as_ptr());
    }
}

/// What is playing, for the panel Windows draws.
///
/// Pushed by the page rather than read from here, because the page is the only
/// one that knows: the shell hands out streams and has no idea which of them is
/// on screen, how far in it is, or whether there is another file after it.
#[cfg(windows)]
#[tauri::command]
fn now_playing(
    state: tauri::State<'_, nowplaying::NowPlaying>,
    #[cfg(desktop)] presence: tauri::State<'_, discord::Presence>,
    playing: nowplaying::Playing,
) -> Result<(), String> {
    /* Discord hears the same report, because it is the same question asked by
    somebody else. What it does with the ones in between is its own business:
    the page sends this every second, and the thread behind `show` keeps only
    the last one and speaks when there is something worth saying. */
    #[cfg(desktop)]
    presence.show(discord::Snapshot {
        title: playing.title.clone(),
        subtitle: playing.subtitle.clone(),
        album: playing.album.clone(),
        music: playing.music,
        playing: playing.playing,
        duration: playing.duration,
        position: playing.position,
        artwork: playing.artwork.clone(),
    });

    state.update(&playing)
}

/// How much of what is playing may be shown on Discord.
///
/// Pushed from the page, which owns the settings, rather than read from a file
/// here. Called once when the player starts and again whenever either switch
/// moves.
#[cfg(desktop)]
#[tauri::command]
fn discord_presence(state: tauri::State<'_, discord::Presence>, settings: discord::Settings) {
    state.configure(settings);
}

/// What the presence is doing, so the settings panel can say.
///
/// The module fails quietly on purpose, because a player must not stop for
/// Discord. That leaves a switch that is on, a Discord that is closed and a
/// card that was refused looking identical from the outside, which is fine
/// during a film and useless to somebody working out why their profile is
/// blank.
#[cfg(desktop)]
#[tauri::command]
fn discord_status(state: tauri::State<'_, discord::Presence>) -> discord::Status {
    state.status()
}

pub fn run() {
    #[cfg(windows)]
    name_this_program();

    let argv: Vec<String> = std::env::args().collect();
    let launch_file = file_from_args(&argv, &std::env::current_dir().unwrap_or_default());

    let builder = tauri::Builder::default();

    // Registered before every other plugin, as the plugin requires: it has to
    // decide whether this process is the primary one before anything else
    // starts claiming resources.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        // A second launch is someone double-clicking another video while
        // Terso is already open. Opening a second window there would be
        // wrong. Hand the path to the running window and raise it instead.
        if let Some(path) = file_from_args(&argv, Path::new(&cwd)) {
            // The event only says that a file is waiting. A page that is still
            // loading misses it, and finds the file when it is ready.
            app.state::<PendingOpen>().leave(path);
            let _ = app.emit("cadence://open-file", ());
        }
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    let builder = builder
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingOpen(Mutex::new(launch_file)))
        .manage(MediaState(Mutex::new(Pipeline::Starting)));

    #[cfg(windows)]
    let builder = builder.manage(nowplaying::NowPlaying::idle());

    #[cfg(desktop)]
    let builder = builder
        .manage(discord::Presence::start())
        .manage(mini::Mini::default());

    builder
        .invoke_handler(tauri::generate_handler![
            take_launch_file,
            commands::media::media_endpoint,
            commands::media::media_probe,
            commands::media::media_facts,
            commands::media::media_levels,
            commands::media::media_subtitle,
            commands::media::media_script,
            commands::media::media_font_names,
            commands::media::media_pictures,
            commands::library::library_index,
            commands::library::library_watch,
            commands::library::library_unwatch,
            commands::library::library_kind,
            commands::library::library_scan,
            commands::library::music_tags,
            commands::library::music_format,
            commands::library::music_colour,
            commands::library::music_write,
            commands::playlists::playlist_all,
            commands::playlists::playlist_create,
            commands::playlists::playlist_set,
            commands::playlists::playlist_rename,
            commands::playlists::playlist_delete,
            commands::playlists::playlist_import,
            commands::playlists::playlist_export,
            plays::plays_all,
            plays::plays_add,
            plays::plays_move,
            plays::plays_clear,
            commands::pick::pick_picture,
            commands::pick::pick_playlist,
            commands::pick::pick_playlist_target,
            files::file_is_there,
            fingerprint::file_fingerprint,
            fingerprint::file_is_gone,
            files::folder_playlist,
            files::subtitles_beside,
            files::reveal,
            files::open_site,
            #[cfg(windows)]
            now_playing,
            #[cfg(windows)]
            snap::snap_layouts,
            #[cfg(windows)]
            film::film_open,
            #[cfg(windows)]
            film::film_order,
            #[cfg(windows)]
            film::film_capture,
            #[cfg(windows)]
            film::film_place,
            #[cfg(windows)]
            film::film_close,
            #[cfg(desktop)]
            mini::mini_player,
            #[cfg(desktop)]
            discord_presence,
            #[cfg(desktop)]
            discord_status
        ])
        .setup(|app| {
            /* The library, read back from where it was last written. Managed
            here rather than beside the states above because it needs a place
            to keep itself, and where that is is a question only the app can
            answer. A machine that will not give up a data directory still
            plays music; it just cannot remember it between launches. */
            let store = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("cadence"));
            app.manage(library::Library::open(&store));
            app.manage(playlists::PlaylistStore::open(&store));
            app.manage(plays::Plays::open(&store));

            /* The panel Windows shows for whatever is playing. Taken here
            because it belongs to a window, and the window exists by now. A
            machine that will not give it up still plays films. */
            #[cfg(windows)]
            if let Err(err) = app.state::<nowplaying::NowPlaying>().attach(app.handle()) {
                eprintln!("no Now Playing panel: {err}");
            }

            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                app.manage(film::attach(&window));
            }

            /* Started in the background rather than awaited here. Preparing it
            means running FFmpeg twice to find out what it can do, and the
            window should be on screen before that finishes: someone who
            double-clicked a file is watching for a window, not for a codec
            survey. The page asks for the endpoint when it needs one. */
            let handle = app.handle().clone();
            let resources = app.path().resource_dir().map(|dir| dir.join("ffmpeg"));
            let cache = app.path().app_cache_dir().ok();
            app.manage(measured::Measured::new(
                cache.as_ref().map(|dir| dir.join("measured")),
            ));

            tauri::async_runtime::spawn(async move {
                let started = match resources {
                    Ok(dir) => {
                        media::Media::start(dir, cache.map(|dir| dir.join("pictures"))).await
                    }
                    Err(err) => Err(err.to_string()),
                };

                let settled = match started {
                    Ok(media) => Pipeline::Ready(media),
                    Err(err) => {
                        eprintln!("Terso: no playback pipeline ({err})");
                        Pipeline::Unavailable
                    }
                };

                // Recorded either way. Leaving it on `Starting` after a failure
                // would make every caller wait out the full timeout for an
                // answer already known.
                if let Some(state) = handle.try_state::<MediaState>() {
                    if let Ok(mut slot) = state.0.lock() {
                        *slot = settled;
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Terso");
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn opened(args: &[&str]) -> Option<String> {
        let args: Vec<String> = args.iter().map(|a| a.to_string()).collect();
        file_from_args(&args, Path::new(r"D:\Films\Old"))
    }

    #[test]
    fn a_relative_path_is_read_from_the_folder_it_was_typed_in() {
        let film = |name| opened(&["cadence.exe", name]);
        assert_eq!(film("Film.mkv").unwrap(), r"D:\Films\Old\Film.mkv");
        assert_eq!(film(r".\a\Film.mkv").unwrap(), r"D:\Films\Old\a\Film.mkv");
        assert_eq!(film("../آخر قطار.mp4").unwrap(), r"D:\Films\آخر قطار.mp4");
        assert_eq!(film(r"\Film.mkv").unwrap(), r"D:\Film.mkv");
    }

    #[test]
    fn the_last_file_waits_for_the_page_and_is_handed_over_once() {
        let pending = PendingOpen(Mutex::new(Some("launch.mkv".into())));
        pending.leave("second.mkv".into());
        pending.leave("third.mkv".into());
        assert_eq!(pending.take().as_deref(), Some("third.mkv"));
        assert_eq!(pending.take(), None);
    }

    #[test]
    fn a_whole_path_and_a_link_are_left_alone() {
        for file in [
            r"C:\Music\Song.flac",
            r"\\server\share\Film.mkv",
            "https://example.com/film.mp4",
        ] {
            assert_eq!(opened(&["cadence.exe", "--flag", file]).unwrap(), file);
        }
        assert_eq!(opened(&["cadence.exe", "--flag"]), None);
        assert_eq!(opened(&["cadence.exe"]), None);
    }
}
