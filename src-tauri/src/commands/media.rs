//! Everything the player asks about the file it is playing.

use std::sync::Mutex;

use crate::facts::Facts;
use crate::measured::Measured;
use crate::{fonts, media};

/// The FFmpeg pipeline, and whether it is still being built.
///
/// `Unavailable` when the binaries could not be found or the socket could not
/// be opened. Playback then falls back to what the webview can open on its own,
/// which is MP4 and WebM: less than the player promises, but a window that
/// still works beats one that refuses to start.
pub enum Pipeline {
    Starting,
    Ready(std::sync::Arc<media::Media>),
    Unavailable,
}

pub struct MediaState(pub Mutex<Pipeline>);

/// How long a caller will wait for startup before giving up on it.
const PIPELINE_WAIT: std::time::Duration = std::time::Duration::from_secs(30);

/// The pipeline, once startup has settled one way or the other.
///
/// Waiting is the whole point of this function. Startup runs FFmpeg several
/// times to find out what this machine can encode, and a page that asks the
/// moment it loads gets there first, as does anyone who double-clicked a video
/// to launch the app, which is the most common way it starts. Answering "there
/// is no pipeline" while one is being built is a lie the page has no way to
/// tell from the truth, and it believes it for as long as it runs.
pub async fn pipeline(
    state: &tauri::State<'_, MediaState>,
) -> Option<std::sync::Arc<media::Media>> {
    let deadline = std::time::Instant::now() + PIPELINE_WAIT;
    loop {
        {
            // Scoped so the guard is dropped before the sleep below: a lock
            // held across an await is a lock held for fifty milliseconds.
            let guard = state.0.lock().ok()?;
            match &*guard {
                Pipeline::Ready(media) => return Some(media.clone()),
                Pipeline::Unavailable => return None,
                Pipeline::Starting => {}
            }
        }
        if std::time::Instant::now() >= deadline {
            return None;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
}

/// Where the page should fetch streams and frames from, and the token that
/// admits it.
#[tauri::command]
pub async fn media_endpoint(
    state: tauri::State<'_, MediaState>,
) -> Result<Option<media::Endpoint>, ()> {
    Ok(pipeline(&state).await.map(|media| media.endpoint()))
}

/// Everything FFmpeg can tell us about a file: streams, codecs, languages,
/// duration. The page decides what to show from it.
#[tauri::command]
pub async fn media_probe(
    state: tauri::State<'_, MediaState>,
    path: String,
) -> Result<serde_json::Value, String> {
    match pipeline(&state).await {
        Some(media) => media.describe(&path).await,
        None => Err("playback support is not available".into()),
    }
}

/// What a film says about itself that playback has no use for.
#[tauri::command]
pub async fn media_facts(
    state: tauri::State<'_, MediaState>,
    path: String,
) -> Result<Facts, String> {
    match pipeline(&state).await {
        Some(media) => Facts::of(&media, &path).await,
        None => Err("playback support is not available".into()),
    }
}

/// How loud a recording is from beginning to end, for the bars drawn along it.
#[tauri::command]
pub async fn media_levels(
    state: tauri::State<'_, MediaState>,
    measured: tauri::State<'_, Measured>,
    path: String,
) -> Result<Vec<u8>, String> {
    match pipeline(&state).await {
        Some(media) => measured.levels(&media, &path).await,
        None => Err("playback support is not available".into()),
    }
}

/// One subtitle track from inside a file, as WebVTT the page can show.
///
/// A command rather than a route on the socket, unlike streams and frames.
/// Those are large and continuous and belong on a socket; this is a few tens of
/// kilobytes of text asked for once per track. Returning it straight to the
/// caller also keeps it same-origin, and a `<track>` element pointed at another
/// origin is refused unless the video element is opened for cross-origin reads,
/// which is a change with consequences well beyond subtitles.
#[tauri::command]
pub async fn media_subtitle(
    state: tauri::State<'_, MediaState>,
    path: String,
    index: u32,
) -> Result<String, String> {
    match pipeline(&state).await {
        Some(media) => media.subtitle(&path, index).await,
        None => Err("playback support is not available".into()),
    }
}

/// Every font installed on this machine, by name.
///
/// Handed to the renderer as the list of what it may ask for, rather than as
/// the fonts themselves: a machine has hundreds and a script wants three, so
/// they are named here and fetched one at a time as libass finds it needs them.
#[tauri::command]
pub fn media_font_names() -> Vec<&'static str> {
    fonts::names()
}

/// One subtitle track as the script it already is, styles and all.
///
/// Separate from `media_subtitle` because they answer different questions. That
/// one asks for the sentences and gets WebVTT; this asks for the whole script,
/// where each line goes, in what font, at what angle, and gets ASS, which is
/// what libass in the page reads.
///
/// The fonts come with it. A script that names a face the machine does not have
/// is drawn in something else, which for a sign painted onto a wall is the
/// difference between a translation and a caption, so the rip carries the
/// fonts, and they are no use to the page unless it is told they are there.
#[tauri::command]
pub async fn media_script(
    state: tauri::State<'_, MediaState>,
    path: String,
    index: u32,
) -> Result<serde_json::Value, String> {
    let Some(media) = pipeline(&state).await else {
        return Err("playback support is not available".into());
    };

    let script = media.script(&path, index).await?;
    // A film with no fonts attached is ordinary, not an error: most subtitles
    // ask for faces every machine already has.
    let fonts = media.fonts(&path).await.unwrap_or_default();

    Ok(serde_json::json!({ "script": script, "fonts": fonts }))
}

/// The shape of a picture subtitle track: when each line appears, where on the
/// frame it sits, and how large it is.
///
/// Not the pictures. Those come from the socket one at a time, for the reason
/// the socket exists at all, a film carries a thousand or so, and handing them
/// all over on the strength of somebody opening the menu would cost several
/// megabytes to show one line.
///
/// The sizes are on the disc's own canvas, which is the frame the subtitles
/// were authored against and usually the video's own. Scaling them to whatever
/// the window happens to be is the page's job, and it is the only party that
/// knows.
#[tauri::command]
pub async fn media_pictures(
    state: tauri::State<'_, MediaState>,
    path: String,
    index: u32,
) -> Result<serde_json::Value, String> {
    let Some(media) = pipeline(&state).await else {
        return Err("playback support is not available".into());
    };

    let track = media.pictures(&path, index).await?;
    let cues: Vec<serde_json::Value> = track
        .cues
        .iter()
        .map(|cue| {
            serde_json::json!({
                "start": cue.start,
                "end": cue.end,
                "x": cue.x,
                "y": cue.y,
                "width": cue.width,
                "height": cue.height,
            })
        })
        .collect();

    Ok(serde_json::json!({
        "width": track.width,
        "height": track.height,
        "cues": cues,
    }))
}
