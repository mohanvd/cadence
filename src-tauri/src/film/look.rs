//! How the picture looks: where it sits in the window, its colours, its glow.
//!
//! The page speaks in the terms of its own sliders, which are those of CSS
//! filters, and libmpv has controls of its own that come to the same. Measured
//! on a colour chart, every preset lands within two levels in 255 on average.

use serde::Deserialize;

/// Where libmpv's controls stop.
const EDGE: f64 = 100.0;

/// As far as the page zooms, and as far as it lets a picture be dragged.
const ZOOM: f64 = 5.0;
const DRAG: f64 = 50.0;

#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct Look {
    /// Crop to fill the window rather than show all of it.
    fill: bool,
    zoom: f64,
    /// How far it is dragged, in hundredths of its own size.
    x: f64,
    y: f64,
    /// Percent, where 100 changes nothing.
    brightness: f64,
    contrast: f64,
    saturation: f64,
    /// Degrees.
    hue: f64,
    /// Fill the bars round the picture with its own colours.
    glow: bool,
    /// Only the sound is wanted.
    pub hidden: bool,
}

impl Look {
    pub fn settings(&self) -> [(&'static str, String); 10] {
        // A slider multiplies light by this, and the next turns it about the
        // middle grey. Together that is one multiplication and one shift.
        let light = part(self.brightness);
        let contrast = part(self.contrast);
        let edge = |value: f64| format!("{:.2}", value.clamp(-EDGE, EDGE));
        [
            ("panscan", if self.fill { "1" } else { "0" }.into()),
            (
                "video-zoom",
                format!("{:.4}", usual(self.zoom, 1.0).clamp(1.0, ZOOM).log2()),
            ),
            ("video-pan-x", dragged(self.x)),
            ("video-pan-y", dragged(self.y)),
            ("contrast", edge((light * contrast - 1.0) * 100.0)),
            ("brightness", edge((1.0 - contrast) * 50.0)),
            ("saturation", edge((part(self.saturation) - 1.0) * 100.0)),
            // It turns the other way round.
            ("hue", edge(-usual(self.hue, 0.0) / 180.0 * 100.0)),
            (
                "border-background",
                if self.glow { "blur" } else { "color" }.into(),
            ),
            ("background-blur-radius", "64".into()),
        ]
    }
}

fn part(percent: f64) -> f64 {
    usual(percent, 100.0).max(0.0) / 100.0
}

fn dragged(by: f64) -> String {
    format!("{:.4}", usual(by, 0.0).clamp(-DRAG, DRAG) / 100.0)
}

fn usual(value: f64, otherwise: f64) -> f64 {
    if value.is_finite() {
        value
    } else {
        otherwise
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLAIN: Look = Look {
        fill: false,
        zoom: 1.0,
        x: 0.0,
        y: 0.0,
        brightness: 100.0,
        contrast: 100.0,
        saturation: 100.0,
        hue: 0.0,
        glow: false,
        hidden: false,
    };

    fn value(look: &Look, name: &str) -> f64 {
        let (_, value) = look
            .settings()
            .into_iter()
            .find(|(n, _)| *n == name)
            .unwrap();
        value.parse().unwrap()
    }

    #[test]
    fn a_plain_look_changes_nothing() {
        for name in [
            "panscan",
            "video-zoom",
            "video-pan-x",
            "contrast",
            "brightness",
            "saturation",
            "hue",
        ] {
            assert_eq!(value(&PLAIN, name), 0.0, "{name}");
        }
    }

    #[test]
    fn the_sliders_mean_what_they_do_in_css() {
        let vivid = Look {
            brightness: 105.0,
            contrast: 115.0,
            saturation: 140.0,
            ..PLAIN
        };
        assert_eq!(value(&vivid, "contrast"), 20.75);
        assert_eq!(value(&vivid, "brightness"), -7.5);
        assert_eq!(value(&vivid, "saturation"), 40.0);
        assert_eq!(value(&Look { hue: 90.0, ..PLAIN }, "hue"), -50.0);
    }

    #[test]
    fn zoom_doubles_and_stops_where_the_page_stops() {
        assert_eq!(value(&Look { zoom: 2.0, ..PLAIN }, "video-zoom"), 1.0);
        assert_eq!(
            value(
                &Look {
                    zoom: 99.0,
                    ..PLAIN
                },
                "video-zoom"
            ),
            value(
                &Look {
                    zoom: ZOOM,
                    ..PLAIN
                },
                "video-zoom"
            )
        );
        assert_eq!(value(&Look { x: 900.0, ..PLAIN }, "video-pan-x"), 0.5);
    }

    #[test]
    fn nonsense_changes_nothing() {
        let odd = Look {
            zoom: f64::NAN,
            hue: f64::INFINITY,
            brightness: f64::NAN,
            ..PLAIN
        };
        assert_eq!(odd.settings(), PLAIN.settings());
    }
}
