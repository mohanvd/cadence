//! Files, as the person who owns them thinks of them: which can be played,
//! what order they go in, and where they are.

use std::path::{Path, PathBuf};

pub const VIDEO: &[&str] = &[
    "mp4", "mkv", "webm", "mov", "avi", "m4v", "wmv", "flv", "ts", "m2ts", "mts", "mpg", "mpeg",
    "3gp", "ogv",
];

pub const AUDIO: &[&str] = &[
    "mp3", "m4a", "m4b", "flac", "wav", "opus", "ogg", "oga", "aac", "wma", "aiff", "aif", "ape",
    "wv", "mka",
];

pub const SUBTITLES: &[&str] = &["srt", "vtt", "ass", "ssa", "sup"];

/// The ones that say themselves how they are drawn.
pub const DRAWN_SUBTITLES: &[&str] = &["ass", "ssa", "sup"];

/// By name and not by contents: this is asked of whole folders, and opening
/// every file in one to find out would cost far more than being wrong about a
/// stray.
pub fn has_extension(path: &Path, known: &[&str]) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| known.contains(&ext.to_lowercase().as_str()))
}

pub fn is_audio(path: &Path) -> bool {
    has_extension(path, AUDIO)
}

pub fn is_video(path: &Path) -> bool {
    has_extension(path, VIDEO)
}

/// A file's own name.
pub fn name_of(path: &Path) -> String {
    path.file_name().map_or_else(
        || path.to_string_lossy().into_owned(),
        |name| name.to_string_lossy().into_owned(),
    )
}

/// A sleeve sitting beside the music rather than inside it.
///
/// The convention every ripper and every download follows, in the order they
/// are worth trying. Only used for a file with nothing embedded, because what
/// is in the file is about the track and what is in the folder is about the
/// folder, and they disagree on a compilation.
const SLEEVE_NAMES: &[&str] = &["cover", "folder", "front", "album", "albumart", "art"];
const SLEEVE_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp"];

/// The picture file beside `path`, if the folder has one.
pub fn sleeve_beside(path: &Path) -> Option<PathBuf> {
    let folder = path.parent()?;
    for name in SLEEVE_NAMES {
        for extension in SLEEVE_EXTENSIONS {
            let candidate = folder.join(format!("{name}.{extension}"));
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Compare two names the way a person reads them.
///
/// Ordinary string ordering puts "Episode 10" before "Episode 2", because it
/// compares `1` against `2` and stops. Runs of digits are compared as numbers
/// instead, which is the difference between a season playing in order and a
/// season playing in the order 1, 10, 11, 2. Everything else is compared
/// case-insensitively, a character at a time.
pub fn natural_order(a: &str, b: &str) -> std::cmp::Ordering {
    use std::cmp::Ordering;

    let (mut left, mut right) = (a.chars().peekable(), b.chars().peekable());

    loop {
        match (left.peek().copied(), right.peek().copied()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(x), Some(y)) => {
                if x.is_ascii_digit() && y.is_ascii_digit() {
                    let take_number = |it: &mut std::iter::Peekable<std::str::Chars>| {
                        let mut digits = String::new();
                        while it.peek().is_some_and(|c| c.is_ascii_digit()) {
                            digits.push(it.next().unwrap());
                        }
                        // A season can be numbered past what fits in a u64 only
                        // by someone trying to. Treat that as equal and let the
                        // characters after it decide.
                        digits.trim_start_matches('0').parse::<u128>().unwrap_or(0)
                    };
                    match take_number(&mut left).cmp(&take_number(&mut right)) {
                        Ordering::Equal => continue,
                        other => return other,
                    }
                }

                let ordering = x
                    .to_lowercase()
                    .cmp(y.to_lowercase())
                    .then_with(|| x.cmp(&y));
                if ordering != Ordering::Equal {
                    return ordering;
                }
                left.next();
                right.next();
            }
        }
    }
}

/// Everything playable in the same folder as `path`, in the order it should play.
///
/// This is what makes one file into a queue. Nothing is remembered between
/// launches and no list is built by hand: the folder a file was opened from is
/// the playlist, which is how a season of television and an album are both
/// already organised on everyone's disk.
///
/// An empty list is returned for anything unreadable, a file on a drive that
/// has since been unplugged, a folder without permission. The player then has
/// no next file, which is exactly what it should conclude.
#[tauri::command]
pub fn folder_playlist(path: String) -> Vec<String> {
    let file = std::path::Path::new(&path);
    let Some(folder) = file.parent() else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(folder) else {
        return Vec::new();
    };

    let mut playable: Vec<std::path::PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|candidate| candidate.is_file() && (is_audio(candidate) || is_video(candidate)))
        .collect();

    playable.sort_by(|a, b| {
        natural_order(
            &a.file_name().unwrap_or_default().to_string_lossy(),
            &b.file_name().unwrap_or_default().to_string_lossy(),
        )
    });

    playable
        .into_iter()
        .map(|file| file.to_string_lossy().into_owned())
        .collect()
}

/// Whether a file called `name` goes with a film called `film`, both without
/// their extensions and in lower case.
///
/// What follows the film's name has to be set apart from it, or the subtitles
/// of "Episode 10" would be offered to "Episode 1".
fn goes_with(film: &str, name: &str) -> bool {
    !film.is_empty()
        && name
            .strip_prefix(film)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(['.', '_', '-', ' ', '(', '[']))
}

/// The subtitle files beside a film that are named after it, in reading order.
///
/// `Film.srt`, `Film.ar.srt` and `Film.en.ass` go with `Film.mkv`. One that
/// also fits a longer name in the folder belongs to that film instead: with
/// `Film.mkv` beside `Film 2.mkv`, `Film 2.srt` is only the second one's.
#[tauri::command(async)]
pub fn subtitles_beside(path: String) -> Vec<String> {
    let stem = |file: &Path| {
        file.file_stem()
            .map(|stem| stem.to_string_lossy().to_lowercase())
            .unwrap_or_default()
    };

    let file = Path::new(&path);
    let film = stem(file);
    let Some(Ok(entries)) = file.parent().map(std::fs::read_dir) else {
        return Vec::new();
    };

    let beside: Vec<PathBuf> = entries.flatten().map(|entry| entry.path()).collect();
    let longer: Vec<String> = beside
        .iter()
        .filter(|other| is_video(other))
        .map(|other| stem(other))
        .filter(|other| *other != film && goes_with(&film, other))
        .collect();

    let mut found: Vec<PathBuf> = beside
        .into_iter()
        .filter(|candidate| has_extension(candidate, SUBTITLES) && candidate.is_file())
        .filter(|candidate| {
            let name = stem(candidate);
            goes_with(&film, &name) && !longer.iter().any(|other| goes_with(other, &name))
        })
        .collect();
    found.sort_by(|a, b| natural_order(&name_of(a), &name_of(b)));

    found
        .into_iter()
        .map(|file| file.to_string_lossy().into_owned())
        .collect()
}

/// Show a file in the file manager, selected.
///
/// `explorer /select,` rather than opening the folder: the point of asking for
/// this is almost always a particular file among several hundred, and a folder
/// scrolled to the top is a folder you then have to search by hand.
///
/// The path is passed as one argument and never through a shell, so a name
/// with a space, a quote or an ampersand in it reaches Explorer intact, and
/// nothing in it can be read as a command.
#[tauri::command]
pub fn reveal(path: String) -> Result<(), String> {
    let file = std::path::Path::new(&path);
    if !file.exists() {
        return Err("it is not where it was".into());
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", file.display()))
            .creation_flags(0x0800_0000)
            .spawn()
            .map_err(|err| err.to_string())?;
        // Explorer returns a non-zero exit code even when it worked, so there
        // is nothing here worth waiting for or reporting.
        Ok(())
    }

    #[cfg(not(windows))]
    Err("only Windows knows how to do this".into())
}

/// Where the player lives on the web, and where its Discord button goes.
pub const SITE: &str = "https://terso.mohanadtarek.com";

/// Open the site in the person's own browser.
///
/// This address and no other: the page cannot name one, so nothing that gets
/// into the page can send somebody anywhere.
#[tauri::command]
pub fn open_site() -> Result<(), String> {
    #[cfg(windows)]
    return std::process::Command::new("explorer.exe")
        .arg(SITE)
        .spawn()
        .map(|_| ())
        .map_err(|err| err.to_string());

    #[cfg(not(windows))]
    Err("only Windows knows how to do this".into())
}

/// Whether a file is still where the page last saw it.
///
/// Asked after a failure rather than before an attempt. The browser reports a
/// file it cannot fetch and a file it cannot decode as the same thing, a
/// source it does not support, so a video deleted while it sat in a folder
/// queue used to be explained as an unsupported format, which is an answer
/// about the wrong subject entirely.
#[tauri::command]
pub fn file_is_there(path: String) -> bool {
    std::path::Path::new(&path).is_file()
}

#[cfg(test)]
mod tests {
    use super::{is_audio, is_video, natural_order, Path};
    use std::cmp::Ordering;

    /// The case the whole function exists for: a season plays in order.
    #[test]
    fn digits_compare_as_numbers() {
        let mut names = vec!["Episode 10.mkv", "Episode 2.mkv", "Episode 1.mkv"];
        names.sort_by(|a, b| natural_order(a, b));
        assert_eq!(names, ["Episode 1.mkv", "Episode 2.mkv", "Episode 10.mkv"]);
    }

    /// Padded and unpadded numbering are the same numbering.
    #[test]
    fn leading_zeroes_do_not_change_the_number() {
        assert_eq!(natural_order("S01E02", "S1E2"), Ordering::Equal);
        assert_eq!(natural_order("ep007.mp4", "ep8.mp4"), Ordering::Less);
    }

    /// Case is a tiebreak and never more than one: "alpha" precedes "Beta"
    /// because a precedes b, which plain byte ordering gets backwards. Two
    /// names differing only in case still have to be ordered somehow, and
    /// uppercase first is the convention every file manager uses.
    #[test]
    fn case_does_not_decide_before_letters_do() {
        assert_eq!(natural_order("alpha", "Beta"), Ordering::Less);
        assert_eq!(natural_order("Alpha", "alpha"), Ordering::Less);
    }

    /// A shorter name that is otherwise identical comes first.
    #[test]
    fn a_prefix_sorts_before_what_extends_it() {
        assert_eq!(natural_order("part", "part 2"), Ordering::Less);
    }

    /// The whole command over a real folder: what plays, in order, and nothing
    /// that does not. The subtitle and the cover art sitting beside a download
    /// are the reason for the filter, and they are next to every episode
    /// anybody has.
    #[test]
    fn a_folder_lists_what_it_can_play_in_reading_order() {
        let folder = std::env::temp_dir().join(format!(
            "cadence-playlist-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&folder).unwrap();

        for name in [
            "Episode 10.mkv",
            "Episode 2.mp4",
            "Episode 1.avi",
            "Episode 1.srt",
            "cover.jpg",
            "notes.txt",
        ] {
            std::fs::write(folder.join(name), b"").unwrap();
        }

        let listed =
            super::folder_playlist(folder.join("Episode 1.avi").to_string_lossy().into_owned());
        let names: Vec<String> = listed
            .iter()
            .map(|path| {
                std::path::Path::new(path)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();

        std::fs::remove_dir_all(&folder).ok();
        assert_eq!(names, ["Episode 1.avi", "Episode 2.mp4", "Episode 10.mkv"]);
    }

    /// A folder of music is a queue in the same way a season is, and the
    /// filter that keeps `cover.jpg` out must not also keep the album out.
    #[test]
    fn a_folder_of_music_is_a_queue_too() {
        let folder = std::env::temp_dir().join(format!(
            "cadence-album-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&folder).unwrap();

        for name in [
            "10 Closing.flac",
            "02 Second.mp3",
            "01 Opening.m4a",
            "folder.jpg",
            "album.nfo",
        ] {
            std::fs::write(folder.join(name), b"").unwrap();
        }

        let listed =
            super::folder_playlist(folder.join("01 Opening.m4a").to_string_lossy().into_owned());
        let names: Vec<String> = listed
            .iter()
            .map(|path| {
                std::path::Path::new(path)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();

        std::fs::remove_dir_all(&folder).ok();
        assert_eq!(
            names,
            ["01 Opening.m4a", "02 Second.mp3", "10 Closing.flac"]
        );
    }

    /// A path with no folder above it must not panic, and must offer nothing.
    #[test]
    fn something_unreadable_offers_no_queue() {
        assert!(super::folder_playlist(String::new()).is_empty());
    }

    /// The subtitles offered for `film` in a folder holding `files`.
    fn beside(label: &str, film: &str, files: &[&str]) -> Vec<String> {
        let folder = std::env::temp_dir().join(format!(
            "cadence-subtitles-{label}-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&folder).unwrap();
        for name in files {
            std::fs::write(folder.join(name), b"").unwrap();
        }
        let found = super::subtitles_beside(folder.join(film).to_string_lossy().into_owned());
        std::fs::remove_dir_all(&folder).ok();
        found
            .iter()
            .map(|path| super::name_of(Path::new(path)))
            .collect()
    }

    #[test]
    fn subtitles_named_after_the_film_are_found() {
        let found = beside(
            "named",
            "Film.mkv",
            &[
                "Film.mkv",
                "Film.srt",
                "Film.ar.srt",
                "film.EN.ASS",
                "Film_fr.vtt",
                "Film.de.ssa",
                "Film.txt",
                "Film.jpg",
                "Filmography.srt",
                "Other.srt",
            ],
        );
        assert_eq!(
            found,
            [
                "Film.ar.srt",
                "Film.de.ssa",
                "Film.srt",
                "Film_fr.vtt",
                "film.EN.ASS"
            ]
        );
    }

    #[test]
    fn arabic_names_match_like_any_other() {
        let found = beside(
            "arabic",
            "الفيلم الأول.mkv",
            &[
                "الفيلم الأول.mkv",
                "الفيلم الأول.srt",
                "الفيلم الأول.ar.srt",
                "الفيلم الأول.عربي.ass",
                "الفيلم الثاني.srt",
            ],
        );
        assert_eq!(found.len(), 3);
        assert!(found.iter().all(|name| name.starts_with("الفيلم الأول")));
    }

    /// Neither a longer number nor a longer title is the same film.
    #[test]
    fn another_films_subtitles_are_left_to_it() {
        let files = [
            "Episode 1.mkv",
            "Episode 1.srt",
            "Episode 10.mkv",
            "Episode 10.srt",
        ];
        assert_eq!(
            beside("episode", "Episode 1.mkv", &files),
            ["Episode 1.srt"]
        );

        let files = ["Film.mkv", "Film.en.srt", "Film 2.mkv", "Film 2.en.srt"];
        assert_eq!(beside("first", "Film.mkv", &files), ["Film.en.srt"]);
        assert_eq!(beside("second", "Film 2.mkv", &files), ["Film 2.en.srt"]);
    }

    #[test]
    fn something_unreadable_has_no_subtitles() {
        assert!(super::subtitles_beside(String::new()).is_empty());
    }

    #[test]
    fn a_name_says_what_a_file_is() {
        assert!(is_audio(Path::new("01.FLAC")));
        assert!(is_video(Path::new("Concert.mkv")));
        assert!(!is_audio(Path::new("Concert.mkv")));
        assert!(!is_audio(Path::new("cover.jpg")) && !is_video(Path::new("cover.jpg")));
    }
}
