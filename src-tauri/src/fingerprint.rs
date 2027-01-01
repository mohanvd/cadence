//! Knowing a file again after it has been renamed or moved.
//!
//! What was watched, and how far, is kept under a file's whole path. That is
//! right until the file is somewhere else, so a fingerprint is kept beside it.

use std::fs::File;
use std::io::{self, ErrorKind, Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};

use sha2::{Digest, Sha256};

/// How much is read from each end of a file.
const END: u64 = 64 * 1024;

/// The fingerprint of a file: its size, a colon, and a SHA-256 in lower case hex.
///
/// The digest is of the first 64 KB followed by the last 64 KB. In a file
/// shorter than 128 KB the two overlap, and in one shorter than 64 KB both are
/// the whole file; the rule is the same and nothing is padded. The name, the
/// dates and the folder play no part.
///
/// Two ends are enough. The first holds a film's headers and the last its index
/// or its tags, and reading all of a 40 GB file to be surer would take minutes.
///
/// This is the only place the rule is written. Fingerprints are kept on disk
/// and are meant to be compared between computers, so changing anything here
/// makes every one already saved match nothing.
pub fn fingerprint(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let end = size.min(END);
    let mut digest = Sha256::new();
    let mut part = vec![0; end as usize];
    file.read_exact(&mut part)?;
    digest.update(&part);
    file.seek(SeekFrom::Start(size - end))?;
    file.read_exact(&mut part)?;
    digest.update(&part);
    let hex: String = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok(format!("{size}:{hex}"))
}

/// Whether a file has been deleted, renamed or moved away.
///
/// Not the same as whether it can be opened. A drive that is unplugged and a
/// server that is asleep still have their files, so the answer is yes only when
/// the drive is there and says it has no such file.
pub fn is_gone(path: &Path) -> bool {
    match std::fs::metadata(path) {
        Ok(found) => !found.is_file(),
        Err(err) if err.kind() == ErrorKind::NotFound => {
            root_of(path).is_some_and(|root| std::fs::read_dir(root).is_ok())
        }
        Err(_) => false,
    }
}

/// The top of the drive or the share a path is on.
fn root_of(path: &Path) -> Option<PathBuf> {
    let root: PathBuf = path
        .components()
        .take_while(|part| matches!(part, Component::Prefix(_) | Component::RootDir))
        .collect();
    (!root.as_os_str().is_empty()).then_some(root)
}

/// A file's fingerprint, or nothing when it could not be read.
///
/// On a thread of its own: a disk that has spun down takes seconds to answer.
#[tauri::command]
pub async fn file_fingerprint(path: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || fingerprint(Path::new(&path)).ok())
        .await
        .ok()?
}

#[tauri::command]
pub async fn file_is_gone(path: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || is_gone(Path::new(&path)))
        .await
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::Scratch;

    fn film(folder: &Path, name: &str, middle: u8) -> PathBuf {
        let mut bytes = vec![1; 300_000];
        bytes[0..4].copy_from_slice(b"head");
        bytes[150_000] = middle;
        bytes[299_999] = 9;
        let path = folder.join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    /// Saved fingerprints outlive this code, so the rule is pinned to a value.
    #[test]
    fn the_rule_does_not_change() {
        let scratch = Scratch::new();
        let path = scratch.0.join("small.mp4");
        std::fs::write(&path, b"abc").unwrap();
        // SHA-256 of "abcabc": both ends of a small file are all of it.
        assert_eq!(
            fingerprint(&path).unwrap(),
            "3:bbb59da3af939f7af5f360f2ceb80a496e3bae1cd87dde426db0ae40677e1c2c"
        );
    }

    #[test]
    fn a_rename_and_a_copy_keep_the_fingerprint() {
        let scratch = Scratch::new();
        let first = film(&scratch.0, "a.mkv", 0);
        let before = fingerprint(&first).unwrap();
        let copy = scratch.0.join("copy.mkv");
        std::fs::copy(&first, &copy).unwrap();
        assert_eq!(fingerprint(&copy).unwrap(), before);
        assert!(!is_gone(&first));

        let second = scratch.0.join("آخر.mkv");
        std::fs::rename(&first, &second).unwrap();
        assert_eq!(fingerprint(&second).unwrap(), before);
        assert!(is_gone(&first));
    }

    #[test]
    fn either_end_and_the_size_tell_files_apart() {
        let scratch = Scratch::new();
        let path = film(&scratch.0, "a.mkv", 0);
        let whole = std::fs::read(&path).unwrap();
        let before = fingerprint(&path).unwrap();
        for at in [0, 299_999] {
            let mut other = whole.clone();
            other[at] ^= 1;
            std::fs::write(&path, other).unwrap();
            assert_ne!(fingerprint(&path).unwrap(), before);
        }
        let mut longer = whole.clone();
        longer.splice(150_000..150_000, [1]);
        std::fs::write(&path, longer).unwrap();
        assert_ne!(fingerprint(&path).unwrap(), before);
    }

    #[test]
    fn an_empty_file_has_a_fingerprint_and_a_missing_one_has_none() {
        let scratch = Scratch::new();
        let path = scratch.0.join("empty.mp4");
        assert!(fingerprint(&path).is_err());
        std::fs::write(&path, b"").unwrap();
        assert!(fingerprint(&path).unwrap().starts_with("0:"));
    }

    /// The folder went with the file, which is still the file being gone.
    #[test]
    fn a_deleted_folder_takes_its_files() {
        let scratch = Scratch::new();
        assert!(is_gone(&scratch.0.join("no").join("such").join("film.mkv")));
    }

    #[cfg(windows)]
    #[test]
    fn a_drive_that_is_not_there_has_not_lost_its_files() {
        let free = ('D'..='Z')
            .rev()
            .find(|letter| !Path::new(&format!("{letter}:\\")).exists());
        let Some(letter) = free else { return };
        assert!(!is_gone(Path::new(&format!("{letter}:\\Films\\a.mkv"))));
        assert!(!is_gone(Path::new(r"\\no-such-server.invalid\films\a.mkv")));
    }
}
