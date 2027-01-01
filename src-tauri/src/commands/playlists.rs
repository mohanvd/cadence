//! Making, changing and moving playlists.

use crate::library::{Library, Song};
use crate::playlists::{self, Playlist, PlaylistStore};

/// Every playlist, newest last, as they were made.
#[tauri::command(async)]
pub fn playlist_all(store: tauri::State<'_, PlaylistStore>) -> Vec<Playlist> {
    store.all()
}

/// Make a playlist, optionally with something already in it.
///
/// Both at once because both are how one gets made: from the button that says
/// so, with nothing in it, and from a track being put somewhere that does not
/// exist yet, which is the more common of the two and would otherwise be two
/// round trips and a half-made list if the second failed.
#[tauri::command(async)]
pub fn playlist_create(
    store: tauri::State<'_, PlaylistStore>,
    name: String,
    paths: Vec<String>,
) -> Result<Playlist, String> {
    store.create(name, paths)
}

/// Replace what is in a playlist. Adding, removing and reordering are all this.
#[tauri::command(async)]
pub fn playlist_set(
    store: tauri::State<'_, PlaylistStore>,
    id: String,
    paths: Vec<String>,
) -> Result<(), String> {
    store.set(&id, paths)
}

#[tauri::command(async)]
pub fn playlist_rename(
    store: tauri::State<'_, PlaylistStore>,
    id: String,
    name: String,
) -> Result<(), String> {
    store.rename(&id, name)
}

#[tauri::command(async)]
pub fn playlist_delete(store: tauri::State<'_, PlaylistStore>, id: String) -> Result<(), String> {
    store.delete(&id)
}

/// Read an `.m3u` and make a playlist from what it names.
///
/// The interesting part is not the parsing, it is the finding. A playlist made
/// on a phone names files under a root that exists nowhere on a PC, and the
/// music it points at is usually still here under a different one, so a path
/// that leads nowhere is looked up by file name, and then by the title and
/// artist the file's own `#EXTINF` line carried. What comes back says how many
/// were found the hard way and how many were not found at all, because a list
/// that quietly arrives eleven tracks short is worse than one that says so.
#[tauri::command(async)]
pub fn playlist_import(
    library: tauri::State<'_, Library>,
    store: tauri::State<'_, PlaylistStore>,
    path: String,
) -> Result<playlists::Imported, String> {
    let songs = library.snapshot().songs;
    playlists::import(std::path::Path::new(&path), &songs, &store)
}

/// Write a playlist out as an `.m3u`, for anything else to read.
#[tauri::command(async)]
pub fn playlist_export(
    library: tauri::State<'_, Library>,
    store: tauri::State<'_, PlaylistStore>,
    id: String,
    path: String,
) -> Result<usize, String> {
    let lists = store.all();
    let list = lists
        .iter()
        .find(|candidate| candidate.id == id)
        .ok_or_else(|| format!("no playlist {id}"))?;

    /* The library's records, in the playlist's own order. A path with nothing
    behind it is left out rather than written as a bare line: an entry with no
    duration and no label is one no other player can do anything useful with,
    and the file it pointed at is not on this machine anyway. */
    let songs = library.snapshot().songs;
    let by_path: std::collections::HashMap<&str, &Song> = songs
        .iter()
        .map(|song| (song.path.as_str(), song))
        .collect();
    let tracks: Vec<Song> = list
        .paths
        .iter()
        .filter_map(|path| by_path.get(path.as_str()).map(|song| (*song).clone()))
        .collect();

    if tracks.is_empty() {
        return Err("there is nothing in that playlist to write".into());
    }

    playlists::export(std::path::Path::new(&path), &tracks)?;
    Ok(tracks.len())
}
