//! What a film says about itself that is only for telling: how many bits its
//! picture has, and where its chapters begin.
//!
//! Playback needs neither, so neither is part of the inspection that decides
//! how a file is played.

use serde::Serialize;
use serde_json::Value;

use crate::media::Media;

#[derive(Serialize, Debug, PartialEq)]
pub struct Chapter {
    pub start: f64,
    pub end: f64,
    pub title: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Facts {
    /// Bits to each colour of the picture. Nothing for a file without one.
    pub bits: Option<u8>,
    pub chapters: Vec<Chapter>,
}

impl Facts {
    pub async fn of(media: &Media, path: &str) -> Result<Self, String> {
        let probe = media.probe(path).await?;
        let output = media
            .ffprobe()
            .args(["-v", "quiet", "-print_format", "json", "-show_chapters"])
            .arg(path)
            .output()
            .await
            .map_err(|err| err.to_string())?;
        let listed = serde_json::from_slice(&output.stdout).unwrap_or(Value::Null);
        Ok(Self {
            bits: bits_of(&probe),
            chapters: chapters_of(&listed),
        })
    }
}

/// Read from the name of the pixel format: `yuv420p`, `yuv420p10le`, `p010le`.
fn bits_of(probe: &Value) -> Option<u8> {
    let format = probe["streams"].as_array()?.iter().find(|stream| {
        stream["codec_type"] == "video" && stream["disposition"]["attached_pic"] != 1
    })?["pix_fmt"]
        .as_str()?;
    let format = format.trim_end_matches("le").trim_end_matches("be");
    Some(match format {
        _ if format.ends_with("10") => 10,
        _ if format.ends_with("12") && format != "nv12" => 12,
        _ if format.ends_with("16") => 16,
        _ => 8,
    })
}

fn chapters_of(listed: &Value) -> Vec<Chapter> {
    let seconds = |value: &Value| value.as_str()?.parse::<f64>().ok();
    listed["chapters"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|chapter| {
            Some(Chapter {
                start: seconds(&chapter["start_time"])?,
                end: seconds(&chapter["end_time"])?,
                title: chapter["tags"]["title"].as_str().unwrap_or("").to_owned(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn bits_come_from_the_pixel_format() {
        let film = |format: &str| json!({"streams": [{"codec_type": "video", "pix_fmt": format}]});
        for (format, bits) in [
            ("yuv420p", 8),
            ("nv12", 8),
            ("yuv420p10le", 10),
            ("p010le", 10),
            ("yuv422p12le", 12),
        ] {
            assert_eq!(bits_of(&film(format)), Some(bits), "{format}");
        }
    }

    #[test]
    fn a_sleeve_is_not_a_picture() {
        let song = json!({"streams": [
            {"codec_type": "video", "pix_fmt": "yuvj420p", "disposition": {"attached_pic": 1}},
        ]});
        assert_eq!(bits_of(&song), None);
    }

    #[test]
    fn chapters_keep_their_times_and_names() {
        let listed = json!({"chapters": [
            {"start_time": "0.000000", "end_time": "60.500000", "tags": {"title": "الظهر"}},
            {"start_time": "60.500000", "end_time": "90.000000"},
            {"end_time": "91.000000"},
        ]});
        let chapters = chapters_of(&listed);
        assert_eq!(chapters.len(), 2);
        assert_eq!(chapters[0].title, "الظهر");
        assert_eq!((chapters[1].start, chapters[1].end), (60.5, 90.0));
        assert!(chapters_of(&Value::Null).is_empty());
    }
}
