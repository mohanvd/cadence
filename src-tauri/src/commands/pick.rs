//! Asking the person at the keyboard to choose a file.

use tauri_plugin_dialog::{DialogExt, FileDialogBuilder, FilePath};

/// Show one dialog and wait for it. Nothing when it was closed.
async fn ask(
    app: &tauri::AppHandle,
    show: impl FnOnce(FileDialogBuilder<tauri::Wry>, Box<dyn FnOnce(Option<FilePath>) + Send>),
) -> Option<String> {
    let (send, receive) = tokio::sync::oneshot::channel();
    show(
        app.dialog().file(),
        Box::new(move |chosen| {
            let _ = send.send(chosen);
        }),
    );
    let path = receive.await.ok()??.into_path().ok()?;
    Some(path.to_string_lossy().into_owned())
}

/// A picture, for use as a sleeve.
#[tauri::command]
pub async fn pick_picture(app: tauri::AppHandle) -> Option<String> {
    ask(&app, |dialog, done| {
        dialog
            .add_filter("Picture", &["jpg", "jpeg", "png", "webp", "bmp"])
            .pick_file(done)
    })
    .await
}

/// A playlist file to read.
#[tauri::command]
pub async fn pick_playlist(app: tauri::AppHandle) -> Option<String> {
    ask(&app, |dialog, done| {
        dialog
            .add_filter("Playlist", &["m3u", "m3u8"])
            .pick_file(done)
    })
    .await
}

/// Where to write a playlist file.
#[tauri::command]
pub async fn pick_playlist_target(app: tauri::AppHandle, name: String) -> Option<String> {
    // A name somebody gave a list is not always one Windows allows a file.
    let name: String = name
        .chars()
        .map(|c| {
            if "<>:\"/\\|?*".contains(c) || c.is_control() {
                '-'
            } else {
                c
            }
        })
        .collect();
    ask(&app, |dialog, done| {
        dialog
            .add_filter("Playlist", &["m3u8"])
            .set_file_name(format!("{name}.m3u8"))
            .save_file(done)
    })
    .await
}
