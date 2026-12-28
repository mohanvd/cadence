//! What a file says about itself.
//!
//! Tags are not written the way their formats promise. Vorbis comments arrive
//! upper-case, MP4 atoms lower-case, Matroska puts them on the stream rather
//! than the file, and a track number is as likely to read `4/12` as `4`. There
//! are two readers here, one in this process and one that asks ffprobe, and
//! both end in the same forgiving lookups.

use std::collections::HashMap;
use std::path::Path;

use lofty::config::ParseOptions;
use lofty::file::{AudioFile, TaggedFile, TaggedFileExt};
use lofty::picture::PictureType;
use lofty::probe::Probe;
use lofty::tag::ItemKey;

/// Everything a record is made from. All of it can be absent: a rip made in a
/// hurry has no tags at all, and is still a track somebody wants to play.
#[derive(Default, Debug, Clone, PartialEq)]
pub struct Tags {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album_artist: Option<String>,
    pub album: Option<String>,
    pub track: Option<u32>,
    pub disc: Option<u32>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    pub duration: f64,
    /// Whether a sleeve is embedded in the file.
    pub art: bool,
}

/// Open a file by what is in it rather than what it is called.
///
/// Caught, because this parses whatever is on somebody's disk, and one file
/// that trips it must cost its own row and not the whole program.
fn open(path: &Path) -> Option<TaggedFile> {
    std::panic::catch_unwind(|| {
        Probe::open(path)
            .ok()?
            .options(ParseOptions::new())
            .guess_file_type()
            .ok()?
            .read()
            .ok()
    })
    .ok()
    .flatten()
}

/// Read a file's tags in this process.
///
/// Nothing when the format is one this cannot read, or when it could not say
/// how long the file is, which is the sign it was misread.
pub fn read(path: &Path) -> Option<Tags> {
    let file = open(path)?;
    let duration = file.properties().duration().as_secs_f64();
    if duration <= 0.0 {
        return None;
    }

    // The format's own kind of tag first, then any other the file carries: an
    // MP3 with an old tag at the end as well has the longer names in the new.
    let mut tags: Vec<_> = file.primary_tag().into_iter().collect();
    tags.extend(
        file.tags()
            .iter()
            .filter(|tag| Some(tag.tag_type()) != file.primary_tag().map(|own| own.tag_type())),
    );

    let find = |key: ItemKey| {
        tags.iter().find_map(|tag| {
            let values: Vec<&str> = tag
                .get_strings(key)
                .map(tidy)
                .filter(|value| !value.is_empty())
                .collect();
            (!values.is_empty()).then(|| values.join(", "))
        })
    };

    Some(Tags {
        title: find(ItemKey::TrackTitle),
        artist: find(ItemKey::TrackArtist),
        album_artist: find(ItemKey::AlbumArtist),
        album: find(ItemKey::AlbumTitle),
        track: find(ItemKey::TrackNumber).as_deref().and_then(number),
        disc: find(ItemKey::DiscNumber).as_deref().and_then(number),
        year: [
            ItemKey::RecordingDate,
            ItemKey::Year,
            ItemKey::OriginalReleaseDate,
        ]
        .into_iter()
        .find_map(|key| find(key).as_deref().and_then(year)),
        genre: find(ItemKey::Genre),
        duration,
        art: tags.iter().any(|tag| tag.picture_count() > 0),
    })
}

/// How a song is stored, for the line that says so.
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Format {
    pub name: &'static str,
    /// Only for the kinds that keep every sample. The others have no depth, and
    /// their rate says nothing about how they sound.
    pub bits: Option<u8>,
    pub rate: Option<u32>,
}

pub fn format(path: &Path) -> Option<Format> {
    use lofty::file::FileType;

    let file = open(path)?;
    let properties = file.properties();
    let bits = properties.bit_depth();
    let (name, lossless) = match file.file_type() {
        FileType::Flac => ("FLAC", true),
        FileType::Wav => ("WAV", true),
        FileType::Aiff => ("AIFF", true),
        FileType::Ape => ("APE", true),
        FileType::WavPack => ("WavPack", true),
        // An MP4 holds either, and only the lossless one has a depth.
        FileType::Mp4 if bits.is_some() => ("ALAC", true),
        FileType::Mp4 => ("AAC", false),
        FileType::Mpeg => ("MP3", false),
        FileType::Opus => ("Opus", false),
        FileType::Vorbis => ("Vorbis", false),
        _ => return None,
    };
    Some(Format {
        name,
        bits: bits.filter(|_| lossless),
        rate: properties.sample_rate().filter(|_| lossless),
    })
}

/// The sleeve inside a file, as it was stored.
///
/// `Err` when the file is of a kind this cannot open, which is a different
/// answer from a file that opened and has none.
pub fn picture(path: &Path) -> Result<Option<Vec<u8>>, ()> {
    let file = open(path).ok_or(())?;
    let pictures: Vec<_> = file.tags().iter().flat_map(|tag| tag.pictures()).collect();
    // The front if one is marked as the front. Some files carry the back and
    // the disc as well, and in no particular order.
    Ok(pictures
        .iter()
        .find(|picture| picture.pic_type() == PictureType::CoverFront)
        .or_else(|| pictures.first())
        .map(|picture| picture.data().to_vec()))
}

/// Make the same thing of an ffprobe reading.
pub fn from_probe(probe: &serde_json::Value) -> Tags {
    let tags = collect(probe);
    let text = |names: &[&str]| {
        tag(&tags, names)
            .filter(|value| !value.is_empty())
            .map(str::to_owned)
    };
    Tags {
        title: text(&["title"]),
        artist: text(&["artist", "author", "performer"]),
        album_artist: text(&["album_artist", "albumartist", "album artist"]),
        album: text(&["album"]),
        track: tag(&tags, &["track", "tracknumber"]).and_then(number),
        disc: tag(&tags, &["disc", "discnumber", "disk"]).and_then(number),
        year: tag(&tags, &["date", "year", "originalyear", "originaldate"]).and_then(year),
        genre: text(&["genre"]),
        duration: seconds(probe),
        art: has_art(probe),
    }
}

/// How long ffprobe says a file runs, or 0.
pub fn seconds(probe: &serde_json::Value) -> f64 {
    probe
        .get("format")
        .and_then(|format| format.get("duration"))
        .and_then(|value| value.as_str())
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(0.0)
}

/// Some rippers pad fixed-width fields with spaces or nulls.
fn tidy(text: &str) -> &str {
    text.trim_matches(|c: char| c.is_whitespace() || c == '\0')
}

/// Every tag in the file, from wherever the container keeps them.
///
/// The file's own tags first and the audio stream's after, filling only what
/// the first left empty. Most formats keep everything in the first place;
/// Matroska is the one that routinely uses both, and there the file is the
/// better witness, a stream title in an `.mka` is as often the codec's name
/// as the song's.
fn collect(probe: &serde_json::Value) -> HashMap<String, String> {
    let mut tags: HashMap<String, String> = HashMap::new();

    let mut absorb = |value: Option<&serde_json::Value>| {
        let Some(map) = value.and_then(|tags| tags.as_object()) else {
            return;
        };
        for (key, value) in map {
            if let Some(text) = value.as_str() {
                tags.entry(key.to_lowercase())
                    .or_insert_with(|| tidy(text).to_owned());
            }
        }
    };

    absorb(probe.get("format").and_then(|format| format.get("tags")));

    if let Some(streams) = probe.get("streams").and_then(|value| value.as_array()) {
        for stream in streams {
            if stream.get("codec_type").and_then(|v| v.as_str()) == Some("audio") {
                absorb(stream.get("tags"));
            }
        }
    }

    tags
}

/// The first of these names that the file actually carries.
fn tag<'a>(tags: &'a HashMap<String, String>, names: &[&str]) -> Option<&'a str> {
    names
        .iter()
        .find_map(|name| tags.get(*name))
        .map(String::as_str)
}

/// A track or disc number, from any of the ways one is written.
///
/// `4`, `04`, and `4/12` all mean four. The part after the slash is how many
/// there are in total, which is a fact about the album rather than the track.
fn number(value: &str) -> Option<u32> {
    value
        .split(['/', '-', ','])
        .next()?
        .trim()
        .parse::<u32>()
        .ok()
        .filter(|number| *number > 0)
}

/// A year, from a tag that may be a year or may be a whole date.
///
/// `2026`, `2026-05-01` and `2026/05/01` all mean 2026. Anything that does not
/// start with four digits is not a date this can read, and guessing at it would
/// put albums in the wrong decade rather than in no decade.
fn year(value: &str) -> Option<i32> {
    let digits: String = value
        .trim()
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    if digits.len() != 4 {
        return None;
    }
    digits.parse::<i32>().ok().filter(|year| *year > 0)
}

/// Whether a sleeve is embedded in the file.
///
/// The `attached_pic` flag rather than the presence of a video stream: cover
/// art *is* a video stream as far as the container is concerned, and so is the
/// video in a music video. Only one of the two is a sleeve.
fn has_art(probe: &serde_json::Value) -> bool {
    probe
        .get("streams")
        .and_then(|value| value.as_array())
        .is_some_and(|streams| {
            streams.iter().any(|stream| {
                stream
                    .get("disposition")
                    .and_then(|disposition| disposition.get("attached_pic"))
                    .and_then(|value| value.as_u64())
                    == Some(1)
            })
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn probe_with(tags: serde_json::Value) -> serde_json::Value {
        serde_json::json!({
            "streams": [{ "index": 0, "codec_type": "audio", "codec_name": "flac" }],
            "format": { "duration": "241.5", "tags": tags }
        })
    }

    #[test]
    fn tags_are_found_whatever_case_they_were_written_in() {
        let tags = from_probe(&probe_with(serde_json::json!({
            "TITLE": "Opening",
            "ARTIST": "Auva",
            "ALBUMARTIST": "Various",
            "ALBUM": "First Light",
            "DATE": "2026-05-01",
        })));
        assert_eq!(tags.title.as_deref(), Some("Opening"));
        assert_eq!(tags.artist.as_deref(), Some("Auva"));
        assert_eq!(tags.album_artist.as_deref(), Some("Various"));
        assert_eq!(tags.album.as_deref(), Some("First Light"));
        assert_eq!(tags.year, Some(2026));
        assert_eq!(tags.duration, 241.5);
    }

    /// A tag filled in with nothing is a tag nobody filled in. Carrying the
    /// empty string forward produces a library grouped under a blank album.
    #[test]
    fn a_blank_tag_counts_as_no_tag() {
        let tags = from_probe(&probe_with(
            serde_json::json!({ "title": "   ", "album": "" }),
        ));
        assert_eq!(tags.title, None);
        assert_eq!(tags.album, None);
    }

    #[test]
    fn a_track_number_may_say_how_many_there_are() {
        assert_eq!(number("4"), Some(4));
        assert_eq!(number("04"), Some(4));
        assert_eq!(number("4/12"), Some(4));
        assert_eq!(number("0"), None);
        assert_eq!(number("side b"), None);
    }

    #[test]
    fn a_year_may_be_written_as_a_whole_date() {
        assert_eq!(year("2026"), Some(2026));
        assert_eq!(year("2026-05-01"), Some(2026));
        assert_eq!(year("2026/05/01"), Some(2026));
        // Two digits is not a year this can place in a century.
        assert_eq!(year("96"), None);
        assert_eq!(year("unknown"), None);
    }

    /// A music video's picture is a video stream and so is a sleeve. Only the
    /// flag tells them apart, and reading the stream instead would put a still
    /// from the video on the tile.
    #[test]
    fn only_an_attached_picture_counts_as_a_sleeve() {
        let sleeve = serde_json::json!({
            "streams": [
                { "codec_type": "audio", "codec_name": "mp3" },
                { "codec_type": "video", "codec_name": "mjpeg",
                  "disposition": { "attached_pic": 1 } },
            ]
        });
        let video = serde_json::json!({
            "streams": [
                { "codec_type": "audio", "codec_name": "aac" },
                { "codec_type": "video", "codec_name": "h264",
                  "disposition": { "attached_pic": 0 } },
            ]
        });
        assert!(has_art(&sleeve));
        assert!(!has_art(&video));
    }
}
