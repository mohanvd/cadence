//! The questions this program was written to answer.
//!
//! Each is measured on the machine it runs on, with the film somebody opened,
//! and reported as a number beside the number that would have been good enough.

use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{LogicalSize, WebviewWindow};

use crate::{host::Host, mpv::Mpv, Signals};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    name: &'static str,
    value: String,
    /// `None` for something reported rather than judged.
    ok: Option<bool>,
}

#[derive(Serialize, Clone)]
pub struct Report {
    pub lines: Vec<Line>,
    pub passed: bool,
}

struct Lines(Vec<Line>);

impl Lines {
    fn fact(&mut self, name: &'static str, value: impl Into<String>) {
        self.0.push(Line {
            name,
            value: value.into(),
            ok: None,
        });
    }
    fn test(&mut self, name: &'static str, ok: bool, value: impl Into<String>) {
        self.0.push(Line {
            name,
            value: value.into(),
            ok: Some(ok),
        });
    }
}

/// Where a run on a build machine leaves its marks, so that something outside
/// can photograph the window at the right moments.
pub struct Marks<'a>(pub Option<&'a Path>);

impl Marks<'_> {
    fn pause_for(&self, name: &str) {
        if let Some(dir) = self.0 {
            let _ = std::fs::write(dir.join(format!("{name}.ready")), b"");
            std::thread::sleep(Duration::from_millis(3500));
        }
    }
}

const PATIENCE: Duration = Duration::from_secs(12);

pub fn run(
    mpv: &Mpv,
    signals: &Arc<Signals>,
    host: Host,
    window: &WebviewWindow,
    marks: &Marks,
) -> Report {
    let mut out = Lines(Vec::new());
    let get = |name: &str| mpv.get(name).unwrap_or_else(|| "none".into());

    /* ── What is open, and how it is being played ── */
    out.fact("libmpv", get("mpv-version"));
    out.fact(
        "Film",
        format!(
            "{} × {}, {}, {}, {} fps",
            get("video-params/w"),
            get("video-params/h"),
            get("current-tracks/video/codec"),
            get("video-params/pixelformat"),
            mpv.number("container-fps")
                .map_or("?".into(), |fps| format!("{fps:.3}")),
        ),
    );
    out.fact(
        "Brightness",
        format!(
            "{} in the file, {} to the screen",
            get("video-params/gamma"),
            get("video-target-params/gamma")
        ),
    );
    out.fact(
        "Decoding",
        match get("hwdec-current").as_str() {
            "no" | "none" => "on the processor".to_owned(),
            method => format!("on the graphics card, {method}"),
        },
    );
    out.fact(
        "Drawing",
        format!(
            "{} through {}",
            get("current-vo"),
            get("current-gpu-context")
        ),
    );
    out.fact(
        "Sound",
        format!(
            "{}, {} channels, {}",
            get("current-tracks/audio/codec"),
            get("audio-params/channel-count"),
            get("current-ao")
        ),
    );

    /* ── Whether anybody can see it ──
    Everything below can pass with the picture hidden behind something, and
    once did. So the film is turned white and then black, and the screen is
    asked whether it changed. */
    let _ = mpv.set("pause", "yes");
    let shade = |level: &str| {
        let _ = mpv.set("brightness", level);
        std::thread::sleep(Duration::from_millis(700));
        host.seen()
    };
    let (light, dark) = (shade("100"), shade("-100"));
    let _ = mpv.set("brightness", "0");
    let _ = mpv.set("pause", "no");
    let difference = light
        .iter()
        .zip(&dark)
        .map(|(a, b)| (0..3).map(|i| (a[i] - b[i]).abs()).sum::<i32>() / 3)
        .sum::<i32>()
        / light.len().max(1) as i32;
    out.test(
        "The film can be seen",
        difference > 60,
        format!("the screen changed by {difference} of 255 when the film did"),
    );

    let duration = mpv.number("duration").unwrap_or(0.0);
    if duration < 20.0 {
        out.test("Length", false, "open something longer than 20 seconds");
        return Report {
            lines: out.0,
            passed: false,
        };
    }
    let frame = mpv
        .number("container-fps")
        .filter(|fps| *fps > 1.0)
        .map_or(0.05, |fps| 1.0 / fps);
    marks.pause_for("playing");

    /* ── Seeking lands where it was asked to ── */
    let _ = mpv.set("pause", "yes");
    let mut times = Vec::new();
    let mut misses = Vec::new();
    let mut lost = 0;
    for step in 0..16_u32 {
        // Spread over the film in an order that is never two neighbours in a row.
        let share = f64::from((step * 7) % 16) / 16.0 * 0.90 + 0.04;
        let target = duration * share + 0.37;
        let before = signals.restarts();
        let asked = Instant::now();
        if mpv
            .command(&["seek", &format!("{target:.3}"), "absolute+exact"])
            .is_err()
            || !signals.wait_past(before, PATIENCE)
        {
            lost += 1;
            continue;
        }
        times.push(asked.elapsed().as_secs_f64() * 1000.0);
        misses.push((mpv.number("time-pos").unwrap_or(-1.0) - target).abs());
    }
    let worst_miss = misses.iter().copied().fold(0.0, f64::max);
    out.test(
        "Seek accuracy",
        lost == 0 && worst_miss <= frame * 1.5 + 0.002,
        format!(
            "furthest off {:.0} ms, one frame is {:.0} ms",
            worst_miss * 1000.0,
            frame * 1000.0
        ),
    );
    times.sort_by(f64::total_cmp);
    if !times.is_empty() {
        out.test(
            "Seek time",
            times[times.len() / 2] < 250.0,
            format!(
                "usually {:.0} ms, slowest {:.0} ms",
                times[times.len() / 2],
                times[times.len() - 1]
            ),
        );
    }

    /* ── Dragging along the timeline ── */
    for step in 0..40_u32 {
        let target = duration * (0.1 + 0.8 * f64::from(step) / 40.0);
        let _ = mpv.command(&["seek", &format!("{target:.3}"), "absolute+keyframes"]);
        std::thread::sleep(Duration::from_millis(25));
    }
    let target = duration * 0.4;
    let before = signals.restarts();
    let asked = Instant::now();
    let _ = mpv.command(&["seek", &format!("{target:.3}"), "absolute+exact"]);
    let mut settled = false;
    let mut seen = before;
    while asked.elapsed() < PATIENCE {
        if !signals.wait_past(seen, Duration::from_millis(1500)) {
            break;
        }
        seen = signals.restarts();
        if (mpv.number("time-pos").unwrap_or(-1.0) - target).abs() <= frame * 1.5 + 0.002 {
            settled = true;
            break;
        }
    }
    out.test(
        "Dragging",
        settled && asked.elapsed() < Duration::from_millis(1500),
        format!(
            "settled {:.0} ms after letting go",
            asked.elapsed().as_secs_f64() * 1000.0
        ),
    );

    /* ── Playing keeps time ── */
    let _ = mpv.set("pause", "no");
    std::thread::sleep(Duration::from_millis(700));
    let dropped = |mpv: &Mpv| {
        mpv.number("frame-drop-count").unwrap_or(0.0)
            + mpv.number("decoder-frame-drop-count").unwrap_or(0.0)
    };
    let mut pace = |speed: f64, name: &'static str| {
        let _ = mpv.set("speed", &speed.to_string());
        std::thread::sleep(Duration::from_millis(700));
        let (drops, position, clock) = (
            dropped(mpv),
            mpv.number("time-pos").unwrap_or(0.0),
            Instant::now(),
        );
        std::thread::sleep(Duration::from_secs(5));
        let moved = mpv.number("time-pos").unwrap_or(0.0) - position;
        let ratio = moved / clock.elapsed().as_secs_f64();
        let lost = dropped(mpv) - drops;
        out.test(
            name,
            (ratio - speed).abs() < 0.03 * speed && lost <= 2.0,
            format!("ran at {ratio:.2}×, {lost:.0} frames dropped in 5 seconds"),
        );
    };
    pace(1.0, "Plays at 1×");
    pace(1.75, "Plays at 1.75×");
    let _ = mpv.set("speed", "1");

    /* ── The other tracks ── */
    let tracks: Vec<serde_json::Value> = mpv
        .get("track-list")
        .and_then(|list| serde_json::from_str(&list).ok())
        .unwrap_or_default();
    let ids = |kind: &str| -> Vec<i64> {
        tracks
            .iter()
            .filter(|track| track["type"] == kind)
            .filter_map(|track| track["id"].as_i64())
            .collect()
    };
    let (sounds, subtitles) = (ids("audio"), ids("sub"));
    if sounds.len() > 1 {
        let position = mpv.number("time-pos").unwrap_or(0.0);
        let clock = Instant::now();
        let _ = mpv.set("aid", &sounds[1].to_string());
        std::thread::sleep(Duration::from_millis(1200));
        let drift =
            (mpv.number("time-pos").unwrap_or(0.0) - position - clock.elapsed().as_secs_f64())
                .abs();
        out.test(
            "Changing the sound track",
            get("aid") == sounds[1].to_string() && drift < 0.5,
            format!(
                "{} tracks, the film moved {:.0} ms",
                sounds.len(),
                drift * 1000.0
            ),
        );
        let _ = mpv.set("aid", &sounds[0].to_string());
    }
    if let Some(first) = subtitles.first() {
        let _ = mpv.set("sid", &first.to_string());
        std::thread::sleep(Duration::from_millis(400));
        out.test(
            "Subtitles",
            get("sid") == first.to_string(),
            format!("{} tracks in the file", subtitles.len()),
        );
    }

    /* ── The window changes and the picture goes with it ── */
    let drops = dropped(mpv);
    let mut fitted = true;
    let settle = || {
        std::thread::sleep(Duration::from_millis(900));
        host.fits()
    };
    for (width, height) in [(900.0, 560.0), (1100.0, 500.0), (1280.0, 760.0)] {
        let _ = window.set_size(LogicalSize::new(width, height));
        fitted &= settle();
    }
    let _ = window.set_fullscreen(true);
    fitted &= settle();
    marks.pause_for("fullscreen");
    let _ = window.set_fullscreen(false);
    fitted &= settle();
    out.test(
        "Resizing and fullscreen",
        fitted,
        format!(
            "{:.0} frames dropped while it changed",
            dropped(mpv) - drops
        ),
    );
    marks.pause_for("window");

    let passed = out.0.iter().all(|line| line.ok != Some(false));
    Report {
        lines: out.0,
        passed,
    }
}
