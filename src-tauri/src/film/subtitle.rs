//! Subtitles that libmpv draws: scripts, and the pictures a disc carries.
//!
//! Words are not among them. The page draws those itself, in the viewer's own
//! style.

use std::path::Path;

use serde::Deserialize;

use crate::files::{has_extension, DRAWN_SUBTITLES};

/// How a file's letters are written down. The page works it out, because it
/// reads the plain ones too and has one way of telling for both.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
pub enum Encoding {
    #[serde(rename = "utf-8")]
    Utf8,
    #[serde(rename = "utf-16le")]
    Utf16Le,
    #[serde(rename = "utf-16be")]
    Utf16Be,
    #[serde(rename = "windows-1250")]
    CentralEuropean,
    #[serde(rename = "windows-1251")]
    Cyrillic,
    #[serde(rename = "windows-1252")]
    Western,
    #[serde(rename = "windows-1254")]
    Turkish,
    #[serde(rename = "windows-1255")]
    Hebrew,
    #[serde(rename = "windows-1256")]
    Arabic,
    #[serde(rename = "iso-8859-7")]
    Greek,
}

impl Encoding {
    /// With the sign that says it is known, and not to be guessed again.
    pub fn name(self) -> &'static str {
        match self {
            Self::Utf8 => "+utf-8",
            Self::Utf16Le => "+utf-16le",
            Self::Utf16Be => "+utf-16be",
            Self::CentralEuropean => "+cp1250",
            Self::Cyrillic => "+cp1251",
            Self::Western => "+cp1252",
            Self::Turkish => "+cp1254",
            Self::Hebrew => "+cp1255",
            Self::Arabic => "+cp1256",
            Self::Greek => "+iso-8859-7",
        }
    }
}

/// Libmpv would read much more than this from a name.
pub fn allowed(path: &Path) -> Result<(), String> {
    if !path.is_absolute() || !path.is_file() {
        return Err("those subtitles are not a file on this computer".into());
    }
    if !has_extension(path, DRAWN_SUBTITLES) {
        return Err("that is not a subtitle file libmpv is given".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_subtitle_file_that_is_there_gets_through() {
        let dir = std::env::temp_dir().join(format!("cadence-drawn-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["a.ASS", "a.sup", "a.srt", "a.mkv", "a.conf"] {
            std::fs::write(dir.join(name), "").unwrap();
        }
        assert!(allowed(&dir.join("a.ASS")).is_ok());
        assert!(allowed(&dir.join("a.sup")).is_ok());
        for name in ["a.srt", "a.mkv", "a.conf", "missing.ass"] {
            assert!(allowed(&dir.join(name)).is_err(), "{name}");
        }
        for name in ["a.ass", "https://example.com/a.ass", "edl://a.ass", ""] {
            assert!(allowed(Path::new(name)).is_err(), "{name}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn an_encoding_is_one_of_these() {
        let read = |name: &str| serde_json::from_value::<Encoding>(name.into());
        assert_eq!(read("windows-1256").unwrap().name(), "+cp1256");
        assert!(read("auto").is_err());
    }
}
