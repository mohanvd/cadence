//! Watching folders, reading them, and changing what a track says it is.

use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{Emitter, State};

use super::media::{pipeline, MediaState};
use crate::library::{self, Index, Library, Report, Song};
use crate::measured::{Colour, Measured};
use crate::tags::{self, Format};

const SCAN_PROGRESS: &str = "library-scan";

/// A page told a number several thousand times a second spends more effort
/// drawing the number than the scan spends reading.
const PROGRESS_EVERY: Duration = Duration::from_millis(100);

/// Everything the library knows, as it stands.
#[tauri::command(async)]
pub fn library_index(library: State<'_, Library>) -> Index {
    library.snapshot()
}

/// Watch a folder. False when it was already covered by another.
#[tauri::command(async)]
pub fn library_watch(library: State<'_, Library>, folder: String) -> bool {
    library.watch(folder)
}

#[tauri::command(async)]
pub fn library_unwatch(library: State<'_, Library>, folder: String) {
    library.unwatch(&folder);
}

/// Say whether a watched folder holds films, courses or music.
#[tauri::command(async)]
pub fn library_kind(
    library: State<'_, Library>,
    folder: String,
    kind: String,
) -> Result<(), String> {
    library.set_kind(&folder, &kind)
}

/// Look over the watched folders. Progress is emitted while it runs.
#[tauri::command]
pub async fn library_scan(
    app: tauri::AppHandle,
    state: State<'_, MediaState>,
    library: State<'_, Library>,
) -> Result<Report, String> {
    let media = pipeline(&state).await;
    let last = Mutex::new(None::<Instant>);
    let progress = |done: usize, total: usize| {
        let Ok(mut last) = last.lock() else { return };
        if done < total && last.is_some_and(|at| at.elapsed() < PROGRESS_EVERY) {
            return;
        }
        *last = Some(Instant::now());
        let _ = app.emit(
            SCAN_PROGRESS,
            serde_json::json!({ "done": done, "total": total }),
        );
    };
    library.scan(media.as_deref(), progress).await
}

/// One file's tags, read now, for something played from outside the library.
///
/// A track opened by double-clicking it in Explorer has never been scanned and
/// may never be, and it still deserves to say who it is by while it plays.
#[tauri::command]
pub async fn music_tags(state: State<'_, MediaState>, path: String) -> Result<Option<Song>, ()> {
    let media = pipeline(&state).await;
    Ok(library::read_one(media.as_deref(), &path).await)
}

/// How an album is stored, when every track of it is stored the same way.
#[tauri::command(async)]
pub fn music_format(paths: Vec<String>) -> Option<Format> {
    let mut formats = paths
        .iter()
        .map(|path| tags::format(std::path::Path::new(path)));
    let first = formats.next()??;
    formats
        .all(|format| format.as_ref() == Some(&first))
        .then_some(first)
}

/// The colour of a song's sleeve, or nothing when it has no clear one.
#[tauri::command]
pub async fn music_colour(
    state: State<'_, MediaState>,
    measured: State<'_, Measured>,
    path: String,
) -> Result<Option<Colour>, ()> {
    let Some(media) = pipeline(&state).await else {
        return Ok(None);
    };
    Ok(measured.colour(&media, &path).await)
}

/// Change what tracks say they are.
///
/// The tags are the fields the page edited; anything absent is left alone, and
/// anything present but empty is cleared. A `cover` is a path to a picture on
/// disk, and replaces whatever sleeve the file had.
///
/// Several files because that is what editing an *album* is. One after another
/// rather than together: they are writes to one folder, and a dozen files being
/// rewritten at once is a way to find out which the antivirus was watching.
#[tauri::command]
pub async fn music_write(
    state: State<'_, MediaState>,
    library: State<'_, Library>,
    paths: Vec<String>,
    tags: BTreeMap<String, String>,
    cover: Option<String>,
) -> Result<Vec<Song>, String> {
    let Some(media) = pipeline(&state).await else {
        return Err("playback support is not available".into());
    };

    let mut written = Vec::with_capacity(paths.len());
    let mut failed: Option<String> = None;

    for path in &paths {
        if let Err(err) = media.write_tags(path, &tags, cover.as_deref()).await {
            // The first failure is remembered and the rest are still tried. An
            // album with one track open elsewhere should end up with eleven
            // changed and one named, not stopped halfway.
            let name = crate::files::name_of(std::path::Path::new(path));
            failed.get_or_insert(format!("{name}: {err}"));
            continue;
        }
        written.extend(library::read_one(Some(&media), path).await);
    }

    library.update(&written);

    match failed {
        Some(err) if written.is_empty() => Err(err),
        Some(err) => Err(format!("{err}, the rest were changed")),
        None => Ok(written),
    }
}
