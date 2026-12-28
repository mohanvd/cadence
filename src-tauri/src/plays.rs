//! How many times each song has been played.
//!
//! Apart from the page's history, which keeps the last few hundred files: a
//! count that forgets is a wrong count.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use crate::store;

type Counts = BTreeMap<String, u32>;

pub struct Plays {
    file: PathBuf,
    counts: Mutex<Counts>,
}

impl Plays {
    pub fn open(dir: &Path) -> Self {
        let file = dir.join("plays.json");
        let counts = Mutex::new(store::load(&file).unwrap_or_default());
        Self { file, counts }
    }

    fn held(&self) -> MutexGuard<'_, Counts> {
        // A count is one number. There is no half-made state to be afraid of.
        self.counts.lock().unwrap_or_else(|held| held.into_inner())
    }

    fn change(&self, change: impl FnOnce(&mut Counts)) -> Result<(), String> {
        let mut counts = self.held();
        change(&mut counts);
        store::save(&self.file, &*counts)
    }
}

/// Every count, by the key the page gives a file.
#[tauri::command(async)]
pub fn plays_all(plays: tauri::State<'_, Plays>) -> Counts {
    plays.held().clone()
}

#[tauri::command(async)]
pub fn plays_add(plays: tauri::State<'_, Plays>, key: String) -> Result<(), String> {
    plays.change(|counts| *counts.entry(key).or_default() += 1)
}

/// A file was renamed or moved, and its count goes with it.
#[tauri::command(async)]
pub fn plays_move(plays: tauri::State<'_, Plays>, from: String, to: String) -> Result<(), String> {
    plays.change(|counts| {
        if let Some(count) = counts.remove(&from) {
            *counts.entry(to).or_default() += count;
        }
    })
}

#[tauri::command(async)]
pub fn plays_clear(plays: tauri::State<'_, Plays>) -> Result<(), String> {
    plays.change(Counts::clear)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::Scratch;

    #[test]
    fn counts_are_kept_between_launches() {
        let scratch = Scratch::new();
        let add = || {
            Plays::open(&scratch.0)
                .change(|counts| *counts.entry("a".into()).or_default() += 1)
                .unwrap();
        };
        add();
        add();
        assert_eq!(Plays::open(&scratch.0).held().get("a"), Some(&2));
    }
}
