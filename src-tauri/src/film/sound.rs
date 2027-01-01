//! How loud a film is, and its equalizer.
//!
//! The same chain the page builds for everything else, so a film sounds the
//! same whichever engine plays it: the bands, then the amplifier, then a limiter
//! that holds down what the two of them would otherwise push past full scale.

/// The most it will amplify, as in `audioChain.ts`.
const MOST: f64 = 3.0;

/// The bands, as in `audioChain.ts`. The name is how each is spoken to later.
const BANDS: [(&str, &str); 5] = [
    ("lowshelf@b0", "f=60:t=s:w=1"),
    ("equalizer@b1", "f=250:t=q:w=1.4"),
    ("equalizer@b2", "f=1000:t=q:w=1.4"),
    ("equalizer@b3", "f=4000:t=q:w=1.4"),
    ("highshelf@b4", "f=16000:t=s:w=1"),
];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Sound {
    /// Up to 1 is an ordinary volume. Past it is amplification.
    gain: f64,
    /// In decibels. All zero when the equalizer is off.
    bands: [f64; 5],
}

impl Sound {
    pub fn set_gain(&mut self, gain: f64) {
        if gain.is_finite() {
            self.gain = gain.clamp(0.0, MOST);
        }
    }

    pub fn set_bands(&mut self, bands: [f64; 5]) {
        self.bands = bands.map(|db| {
            if db.is_finite() {
                db.clamp(-12.0, 12.0)
            } else {
                0.0
            }
        });
    }

    /// Libmpv's volume, which is the cube of what it multiplies by.
    pub fn volume(&self) -> String {
        format!("{:.3}", self.gain.min(1.0).cbrt() * 100.0)
    }

    fn boost(&self) -> f64 {
        self.gain.max(1.0)
    }

    /// Whether there is anything for the filters to do.
    pub fn needs_filters(&self) -> bool {
        self.boost() > 1.0 || self.bands.iter().any(|&db| db != 0.0)
    }

    pub fn filters(&self) -> String {
        let bands: String = BANDS
            .iter()
            .zip(self.bands)
            .map(|((name, shape), db)| format!("{name}={shape}:g={db:.2},"))
            .collect();
        format!(
            "@terso:lavfi=[{bands}volume@boost=volume={:.3},\
             alimiter=limit=0.84:attack=3:release=250:level=0]",
            self.boost()
        )
    }

    /// The same, said to filters that are already there. Putting new ones in
    /// would break the sound for a moment at every step of a slider.
    pub fn adjustments(&self) -> Vec<[String; 5]> {
        let say = |what: &str, value: String, to: &str| {
            ["af-command", "terso", what, &value, to].map(String::from)
        };
        let mut all = vec![say(
            "volume",
            format!("{:.3}", self.boost()),
            "volume@boost",
        )];
        for ((name, _), db) in BANDS.iter().zip(self.bands) {
            all.push(say("gain", format!("{db:.2}"), name));
        }
        all
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(gain: f64) -> Sound {
        let mut sound = Sound::default();
        sound.set_gain(gain);
        sound
    }

    #[test]
    fn the_slider_multiplies_as_the_page_does() {
        assert_eq!(at(1.0).volume(), "100.000");
        // Half as loud, which libmpv cubes back to a half.
        assert_eq!(at(0.5).volume(), "79.370");
        assert_eq!(at(0.0).volume(), "0.000");
    }

    #[test]
    fn past_full_the_filters_amplify() {
        assert!(!at(1.0).needs_filters());
        let loud = at(2.5);
        assert!(loud.needs_filters());
        assert_eq!(loud.volume(), "100.000");
        assert!(loud
            .filters()
            .contains("volume@boost=volume=2.500,alimiter"));
        assert_eq!(at(40.0), at(MOST));
    }

    #[test]
    fn nothing_but_numbers_in_range_reaches_the_filters() {
        let mut sound = at(1.0);
        sound.set_gain(f64::NAN);
        sound.set_bands([99.0, -99.0, f64::INFINITY, 3.0, 0.0]);
        assert_eq!(sound.bands, [12.0, -12.0, 0.0, 3.0, 0.0]);
        assert_eq!(sound.volume(), "100.000");
    }
}
