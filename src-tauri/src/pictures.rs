//! Sleeves and posters, kept once made.
//!
//! Each costs an FFmpeg process, and a wall of album covers asks for eighty at
//! a time, at every launch, because the address they are asked for on changes
//! with the port. So what is made is kept on disk under what it was made from,
//! and only a few are made at once.

use std::collections::HashSet;
use std::future::Future;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tokio::sync::Semaphore;

/// How much disk the pictures may have. About twenty thousand of them.
const ROOM: u64 = 400 * 1024 * 1024;

pub struct Pictures {
    /// Nowhere when the machine would not say where caches go. Everything still
    /// works, and is made again each time.
    dir: Option<PathBuf>,
    /// Making one is a second of a whole core, so a scroll past two hundred
    /// covers must not be two hundred processes.
    making: Semaphore,
    /// Asked for and not there. Only for as long as the program runs, because
    /// somebody may put one there.
    absent: Mutex<HashSet<String>>,
}

impl Pictures {
    pub fn new(dir: Option<PathBuf>) -> Self {
        if let Some(dir) = &dir {
            let _ = std::fs::create_dir_all(dir);
        }
        Self {
            dir,
            making: Semaphore::new(3),
            absent: Mutex::new(HashSet::new()),
        }
    }

    /// The picture under this key, made now if it never has been.
    pub async fn get<F>(&self, key: &str, make: F) -> Result<Vec<u8>, String>
    where
        F: Future<Output = Result<Vec<u8>, String>>,
    {
        if self.absent.lock().is_ok_and(|absent| absent.contains(key)) {
            return Err("no picture".into());
        }
        let file = self.dir.as_ref().map(|dir| dir.join(key));
        let held = |file: &Option<PathBuf>| {
            let bytes = std::fs::read(file.as_ref()?).ok()?;
            (!bytes.is_empty()).then_some(bytes)
        };
        if let Some(bytes) = held(&file) {
            return Ok(bytes);
        }

        let _turn = self.making.acquire().await.map_err(|err| err.to_string())?;
        // Somebody ahead in the queue may have wanted the same one.
        if let Some(bytes) = held(&file) {
            return Ok(bytes);
        }

        match make.await {
            Ok(bytes) => {
                if let Some(file) = file {
                    // Named into place, so a half-written one is never served.
                    let fresh = file.with_extension(uuid::Uuid::new_v4().to_string());
                    if std::fs::write(&fresh, &bytes).is_ok() {
                        let _ = std::fs::rename(&fresh, &file);
                    }
                }
                Ok(bytes)
            }
            Err(err) => {
                if let Ok(mut absent) = self.absent.lock() {
                    absent.insert(key.to_owned());
                }
                Err(err)
            }
        }
    }

    /// Give back the oldest when there are too many.
    pub fn prune(&self) {
        let Some(entries) = self
            .dir
            .as_ref()
            .and_then(|dir| std::fs::read_dir(dir).ok())
        else {
            return;
        };
        let mut held: Vec<_> = entries
            .flatten()
            .filter_map(|entry| {
                let meta = entry.metadata().ok()?;
                Some((meta.modified().ok()?, meta.len(), entry.path()))
            })
            .collect();
        held.sort_by_key(|entry| std::cmp::Reverse(entry.0));
        let mut used = 0;
        for (_, size, path) in held {
            used += size;
            if used > ROOM {
                let _ = std::fs::remove_file(path);
            }
        }
    }
}

/// A name for a picture made from these bytes. Every track on an album carries
/// the same sleeve, and this is what makes them share one.
pub fn key_of(bytes: &[u8], width: u32) -> String {
    name(&("bytes", bytes), width)
}

/// A name for a picture made from this file, as the file is now.
pub fn key_at(path: &Path, at: Option<f64>, width: u32) -> String {
    // To the second. A frame either side is the same picture.
    let at = at.map(|seconds| seconds.round() as u64);
    name(&("file", path, stamp(path), at), width)
}

fn name(what: &impl Hash, width: u32) -> String {
    format!("{}-{width}.jpg", mark(what))
}

/// A short name for anything, the same each time it is asked for.
pub fn mark(what: &impl Hash) -> String {
    let mut hasher = DefaultHasher::new();
    what.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// A short name for a file as it is now. A file that changes gets another.
pub fn mark_at(path: &Path) -> String {
    mark(&("file", path, stamp(path)))
}

fn stamp(path: &Path) -> Option<(u64, Option<std::time::SystemTime>)> {
    let meta = std::fs::metadata(path).ok()?;
    Some((meta.len(), meta.modified().ok()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::Scratch;

    #[test]
    fn a_picture_is_made_once_and_kept() {
        let scratch = Scratch::new();
        let made = std::cell::Cell::new(0);
        let ask = |pictures: &Pictures| {
            tauri::async_runtime::block_on(pictures.get("one-64.jpg", async {
                made.set(made.get() + 1);
                Ok(vec![1, 2, 3])
            }))
        };
        assert_eq!(
            ask(&Pictures::new(Some(scratch.0.clone()))).unwrap(),
            [1, 2, 3]
        );
        // A new launch, which is the whole point.
        assert_eq!(
            ask(&Pictures::new(Some(scratch.0.clone()))).unwrap(),
            [1, 2, 3]
        );
        assert_eq!(made.get(), 1);
    }

    #[test]
    fn a_file_without_one_is_asked_once() {
        let pictures = Pictures::new(None);
        let asked = std::cell::Cell::new(0);
        for _ in 0..3 {
            let answer = tauri::async_runtime::block_on(pictures.get("none", async {
                asked.set(asked.get() + 1);
                Err::<Vec<u8>, _>("no".to_owned())
            }));
            assert!(answer.is_err());
        }
        assert_eq!(asked.get(), 1);
    }

    #[test]
    fn one_sleeve_has_one_name_and_a_changed_file_another() {
        assert_eq!(key_of(b"sleeve", 64), key_of(b"sleeve", 64));
        assert_ne!(key_of(b"sleeve", 64), key_of(b"sleeve", 128));

        let scratch = Scratch::new();
        let film = scratch.0.join("film.mkv");
        std::fs::write(&film, b"one").unwrap();
        let before = key_at(&film, None, 64);
        assert_ne!(before, key_at(&film, Some(90.0), 64));
        std::fs::write(&film, b"longer").unwrap();
        assert_ne!(before, key_at(&film, None, 64));
    }
}
