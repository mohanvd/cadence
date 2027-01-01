//! What is worked out from a file once and then kept: the colour of a sleeve,
//! and how loud each part of a recording is.
//!
//! Both are asked for when something starts playing and neither may hold it up,
//! so both run apart from playback and are kept beside the sleeves.

use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::{Deserialize, Serialize};
use tokio::io::AsyncReadExt;

use crate::media::Media;
use crate::pictures::{self, Pictures};

/// How many levels stand for a whole recording. The page draws fewer bars than
/// this, and how many depends on where it draws them.
const LEVELS: usize = 600;

/// Enough to hear how loud a voice is, and quick to read.
const RATE: usize = 8000;

/// Samples in one reading: a tenth of a second.
const WINDOW: usize = RATE / 10;

/// The colour a sleeve gives the interface, as a hue and chroma in OKLCH. The
/// page chooses the lightness, because it knows what it is drawing on.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Colour {
    pub hue: f32,
    pub chroma: f32,
}

pub struct Measured {
    kept: Pictures,
}

impl Measured {
    pub fn new(dir: Option<PathBuf>) -> Self {
        let kept = Pictures::new(dir);
        kept.prune();
        Self { kept }
    }

    /// The colour of a file's sleeve. Nothing when it has no sleeve, or when no
    /// one hue stands out in it.
    pub async fn colour(&self, media: &Media, path: &str) -> Option<Colour> {
        let sleeve = media.artwork(path, 64).await.ok()?;
        // Named after the sleeve, so an album is worked out once.
        let key = format!("{}.colour", pictures::mark(&("colour", &sleeve)));
        let made = self
            .kept
            .get(&key, async {
                let pixels = pixels(media, sleeve).await?;
                serde_json::to_vec(&colour_of(&pixels)).map_err(|err| err.to_string())
            })
            .await
            .ok()?;
        serde_json::from_slice::<Option<Colour>>(&made).ok()?
    }

    /// How loud a recording is from beginning to end, loudest at 255.
    pub async fn levels(&self, media: &Media, path: &str) -> Result<Vec<u8>, String> {
        let key = format!("{}.levels", pictures::mark_at(Path::new(path)));
        self.kept.get(&key, listen(media, path)).await
    }
}

/// A picture as plain red, green and blue.
async fn pixels(media: &Media, picture: Vec<u8>) -> Result<Vec<u8>, String> {
    use tokio::io::AsyncWriteExt;

    let mut child = media
        .ffmpeg()
        .args(["-hide_banner", "-loglevel", "error", "-i", "pipe:0"])
        .args(["-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24"])
        .arg("pipe:1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|err| err.to_string())?;
    let mut input = child.stdin.take().ok_or("no way in")?;
    // A 64 pixel sleeve is smaller than a pipe holds, so this cannot block.
    input
        .write_all(&picture)
        .await
        .map_err(|err| err.to_string())?;
    drop(input);
    let output = child
        .wait_with_output()
        .await
        .map_err(|err| err.to_string())?;
    if output.stdout.is_empty() {
        return Err("that sleeve could not be read".into());
    }
    Ok(output.stdout)
}

/// The most common hue among the pixels that are clearly coloured.
fn colour_of(pixels: &[u8]) -> Option<Colour> {
    const BINS: usize = 36;
    /// Below this a pixel is a grey with a cast, and says nothing.
    const COLOURED: f32 = 0.045;
    const MOST: f32 = 0.12;

    let mut bins = [(0u32, 0f32, 0f32, 0f32); BINS];
    let mut coloured = 0;
    for pixel in pixels.as_chunks::<3>().0 {
        let (lightness, a, b) = oklab(pixel[0], pixel[1], pixel[2]);
        let chroma = a.hypot(b);
        if chroma < COLOURED || lightness < 0.2 {
            continue;
        }
        coloured += 1;
        let turn = b.atan2(a).to_degrees().rem_euclid(360.0) / 360.0;
        let bin = &mut bins[(turn * BINS as f32) as usize % BINS];
        *bin = (
            bin.0 + 1,
            bin.1 + a / chroma,
            bin.2 + b / chroma,
            bin.3 + chroma,
        );
    }

    // With its neighbours, or a hue on the line between two bins counts half.
    let around = |at: usize| {
        [at + BINS - 1, at, at + 1]
            .iter()
            .map(|at| bins[at % BINS])
            .fold((0, 0.0, 0.0, 0.0), |sum: (u32, f32, f32, f32), bin| {
                (sum.0 + bin.0, sum.1 + bin.1, sum.2 + bin.2, sum.3 + bin.3)
            })
    };
    let (count, a, b, chroma) = (0..BINS).map(around).max_by_key(|bin| bin.0)?;
    let all = pixels.len() / 3;
    // A black sleeve with a red dot is a black sleeve, and one with every
    // colour in it has none.
    if coloured == 0 || coloured * 20 < all || count * 4 < coloured as u32 {
        return None;
    }
    Some(Colour {
        hue: b.atan2(a).to_degrees().rem_euclid(360.0),
        chroma: (chroma / count as f32).min(MOST),
    })
}

/// Björn Ottosson's OKLab, from the sRGB in a picture.
fn oklab(r: u8, g: u8, b: u8) -> (f32, f32, f32) {
    let linear = |value: u8| {
        let value = f32::from(value) / 255.0;
        if value <= 0.04045 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    let (r, g, b) = (linear(r), linear(g), linear(b));
    let l = (0.412_221_46 * r + 0.536_332_55 * g + 0.051_445_995 * b).cbrt();
    let m = (0.211_903_5 * r + 0.680_699_5 * g + 0.107_396_96 * b).cbrt();
    let s = (0.088_302_46 * r + 0.281_718_85 * g + 0.629_978_7 * b).cbrt();
    (
        0.210_454_26 * l + 0.793_617_8 * m - 0.004_072_047 * s,
        1.977_998_5 * l - 2.428_592_2 * m + 0.450_593_7 * s,
        0.025_904_037 * l + 0.782_771_77 * m - 0.808_675_77 * s,
    )
}

/// Decode the sound and note how loud each tenth of a second is.
///
/// Read as it comes: two hours of a lecture is a hundred megabytes even like
/// this, and only the readings are wanted.
async fn listen(media: &Media, path: &str) -> Result<Vec<u8>, String> {
    let mut command = media.ffmpeg();
    command
        .args(["-hide_banner", "-loglevel", "error", "-threads", "1"])
        .args(["-i", path, "-map", "0:a:0", "-vn", "-sn", "-dn"])
        .args(["-ac", "1", "-ar", &RATE.to_string(), "-f", "s16le"])
        .arg("pipe:1")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    // Behind everything else, the decoder that is playing above all.
    #[cfg(windows)]
    command.creation_flags(crate::media::CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY);
    let mut child = command.spawn().map_err(|err| err.to_string())?;
    let mut sound = child.stdout.take().ok_or("no way out")?;

    let mut readings = Vec::new();
    let mut held = Vec::with_capacity(64 * 1024);
    loop {
        let read = sound
            .read_buf(&mut held)
            .await
            .map_err(|err| err.to_string())?;
        if read == 0 {
            break;
        }
        let whole = held.len() - held.len() % (WINDOW * 2);
        readings.extend(held[..whole].chunks(WINDOW * 2).map(loudness));
        held.drain(..whole);
    }
    if held.len() >= 2 {
        readings.push(loudness(&held));
    }

    let ended = child.wait().await.map_err(|err| err.to_string())?;
    // Half a recording, stretched over the whole of it, would be a false one.
    if !ended.success() || readings.is_empty() {
        return Err(format!("could not listen to {path}"));
    }
    Ok(levels_of(&readings))
}

#[cfg(windows)]
const BELOW_NORMAL_PRIORITY: u32 = 0x0000_4000;

/// The mean square of some 16-bit samples.
fn loudness(samples: &[u8]) -> f64 {
    let count = samples.len() / 2;
    let sum: f64 = samples
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| f64::from(i16::from_le_bytes(*pair)).powi(2))
        .sum();
    sum / count.max(1) as f64
}

/// Readings from beginning to end, as `LEVELS` levels.
fn levels_of(readings: &[f64]) -> Vec<u8> {
    let levels: Vec<f64> = (0..LEVELS)
        .map(|at| {
            let from = at * readings.len() / LEVELS;
            let to = ((at + 1) * readings.len()).div_ceil(LEVELS).max(from + 1);
            let part = &readings[from..to.min(readings.len())];
            (part.iter().sum::<f64>() / part.len() as f64).sqrt()
        })
        .collect();
    let loudest = levels.iter().copied().fold(0.0, f64::max);
    if loudest < 1.0 {
        return vec![0; LEVELS];
    }
    levels
        .iter()
        .map(|level| (level / loudest * 255.0).round() as u8)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sleeve(parts: &[(usize, [u8; 3])]) -> Vec<u8> {
        parts
            .iter()
            .flat_map(|(count, pixel)| pixel.repeat(*count))
            .collect()
    }

    #[test]
    fn a_sleeve_gives_its_most_common_hue() {
        let teal = colour_of(&sleeve(&[
            (600, [18, 96, 100]),
            (200, [230, 220, 190]),
            (100, [220, 60, 40]),
        ]))
        .unwrap();
        assert!((180.0..220.0).contains(&teal.hue), "{teal:?}");
        assert!(teal.chroma <= 0.12);
        // Red sits either side of zero, where a plain average would say teal.
        let red = colour_of(&sleeve(&[(50, [220, 20, 60]), (50, [220, 40, 40])])).unwrap();
        assert!(red.hue < 40.0 || red.hue > 340.0, "{red:?}");
    }

    #[test]
    fn a_sleeve_without_a_clear_hue_gives_none() {
        let grey: Vec<u8> = (0..=255).flat_map(|value| [value; 3]).collect();
        assert_eq!(colour_of(&grey), None);
        // One bright dot on black.
        assert_eq!(
            colour_of(&sleeve(&[(990, [8, 8, 8]), (10, [255, 0, 0])])),
            None
        );
        assert_eq!(colour_of(&[]), None);
    }

    #[test]
    fn levels_keep_the_shape_of_the_sound_whatever_its_length() {
        for length in [7, LEVELS, 72_000] {
            let readings: Vec<f64> = (0..length)
                .map(|at| if at < length / 2 { 100.0 } else { 40_000.0 })
                .collect();
            let levels = levels_of(&readings);
            assert_eq!(levels.len(), LEVELS);
            assert_eq!((levels[0], levels[LEVELS - 1]), (13, 255));
        }
        assert_eq!(levels_of(&[0.0; 50]), vec![0; LEVELS]);
    }

    #[test]
    fn loudness_reads_both_signs() {
        let samples: Vec<u8> = [300i16, -300]
            .iter()
            .flat_map(|s| s.to_le_bytes())
            .collect();
        assert_eq!(loudness(&samples), 90_000.0);
    }
}
