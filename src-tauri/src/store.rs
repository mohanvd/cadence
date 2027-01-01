//! Small JSON files that survive a bad moment.
//!
//! A playlist exists nowhere but in the file it is written to, and writing over
//! a file in place has a moment where it is half of one. So the new contents go
//! beside the old, reach the disk, and only then take the name; the contents
//! they replace are kept as `.bak`, which is where a reader looks when the file
//! itself makes no sense.

use std::io::Write;
use std::path::Path;

use serde::{de::DeserializeOwned, Serialize};

/// What was last written, or the time before that, or nothing.
pub fn load<T: DeserializeOwned>(file: &Path) -> Option<T> {
    let parse = |path: &Path| {
        let bytes = std::fs::read(path).ok()?;
        serde_json::from_slice::<T>(&bytes).ok()
    };
    if let Some(held) = parse(file) {
        return Some(held);
    }
    if file.exists() {
        // Out of the way, or the next save would file it over the good copy.
        let _ = std::fs::rename(file, file.with_extension("damaged"));
    }
    parse(&file.with_extension("bak"))
}

pub fn save<T: Serialize>(file: &Path, value: &T) -> Result<(), String> {
    let write = || -> std::io::Result<()> {
        if let Some(folder) = file.parent() {
            std::fs::create_dir_all(folder)?;
        }
        let fresh = file.with_extension("new");
        let mut out = std::fs::File::create(&fresh)?;
        out.write_all(&serde_json::to_vec(value)?)?;
        out.sync_all()?;
        drop(out);
        if file.exists() {
            std::fs::rename(file, file.with_extension("bak"))?;
        }
        std::fs::rename(&fresh, file)
    };
    write().map_err(|err| format!("could not save {}: {err}", file.display()))
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// A folder of this test's own, gone when the test is.
    pub struct Scratch(pub std::path::PathBuf);

    impl Scratch {
        pub fn new() -> Self {
            let folder = std::env::temp_dir().join(format!("cadence-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&folder).unwrap();
            Self(folder)
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_damaged_file_gives_way_to_the_copy_before_it() {
        let scratch = Scratch::new();
        let file = scratch.0.join("lists.json");
        save(&file, &vec!["first"]).unwrap();
        save(&file, &vec!["second"]).unwrap();
        assert_eq!(load::<Vec<String>>(&file).unwrap(), ["second"]);

        std::fs::write(&file, b"[\"sec").unwrap();
        assert_eq!(load::<Vec<String>>(&file).unwrap(), ["first"]);

        // And saving after that must not file the damage over the good copy.
        save(&file, &vec!["third"]).unwrap();
        assert_eq!(load::<Vec<String>>(&file).unwrap(), ["third"]);
        std::fs::remove_file(&file).unwrap();
        assert_eq!(load::<Vec<String>>(&file).unwrap(), ["first"]);
    }

    #[test]
    fn nothing_written_is_nothing_read() {
        assert!(load::<Vec<String>>(&Scratch::new().0.join("none.json")).is_none());
    }
}
