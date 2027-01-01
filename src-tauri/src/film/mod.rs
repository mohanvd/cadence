//! Films, played by libmpv underneath the page.
//!
//! One thread owns all of it. The page's orders, libmpv's events and the wait
//! for a first picture arrive on one channel and are dealt with in turn, so an
//! order never overtakes the one before it, and nothing here waits for a lock.
//! The main thread only ever leaves a message: libmpv asks it about windows, and
//! a main thread waiting for libmpv would be waiting for itself.
//!
//! What the page can ask for is `Order`, and that is all of it. No name of a
//! libmpv command, property or option comes from there.

mod graphics;
mod host;
mod look;
mod mpv;
mod sound;
mod subtitle;

use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, State, Webview, WebviewWindow, WindowEvent};
use tokio::sync::oneshot;

use graphics::{heavy, Drawing};
use host::{Host, Insets};
use look::Look;
use mpv::{Event, Mpv};
use sound::Sound;
use subtitle::Encoding;

/// How long a film has to show its first picture. A disk that was asleep takes
/// several seconds to answer, and that is not a reason to change engines.
const PATIENCE: Duration = Duration::from_secs(20);

/// The position is told this often. It changes with every frame, and the page
/// has nothing to do with most of them.
const TELL_TIME: Duration = Duration::from_millis(100);

/// The window's own colour, from tauri.conf.json.
const GROUND: Color = Color(14, 15, 17, 255);

/// The notes are for finding out why a film was handed over. More than this is
/// not read by anybody.
const NOTES_LIMIT: u64 = 256 * 1024;

/// What may be noted of one film's troubles. Some of them come back with every
/// frame, and the first few say all there is to say.
const COMPLAINTS: u32 = 20;

const WATCHED: [&str; 10] = [
    "pause",
    "time-pos",
    "duration",
    "demuxer-cache-time",
    "paused-for-cache",
    "eof-reached",
    "osd-dimensions",
    "video-params/w",
    "video-params/h",
    "video-params/gamma",
];

const OPTIONS: [(&str, &str); 41] = [
    // Nothing of libmpv's own: no settings file, scripts, keys or controls.
    ("config", "no"),
    ("load-scripts", "no"),
    ("ytdl", "no"),
    ("load-stats-overlay", "no"),
    ("load-console", "no"),
    ("load-auto-profiles", "no"),
    ("load-select", "no"),
    ("load-positioning", "no"),
    ("load-commands", "no"),
    ("load-context-menu", "no"),
    ("osc", "no"),
    ("osd-level", "0"),
    ("input-builtin-bindings", "no"),
    ("input-default-bindings", "no"),
    ("input-vo-keyboard", "no"),
    ("input-cursor", "no"),
    ("cursor-autohide", "no"),
    // The shell and the page already do these.
    ("input-media-keys", "no"),
    ("media-controls", "no"),
    ("stop-screensaver", "no"),
    ("resume-playback", "no"),
    ("save-watch-history", "no"),
    // Only the file that was asked for, and nothing that it points at.
    ("access-references", "no"),
    ("load-unsafe-playlists", "no"),
    ("autoload-files", "no"),
    ("audio-display", "no"),
    // It waits for the next film rather than leaving, and stays on the last
    // picture of this one.
    ("idle", "yes"),
    ("force-window", "no"),
    ("keep-open", "yes"),
    ("vo", "gpu-next"),
    ("gpu-api", "d3d11"),
    ("hwdec", "auto-safe"),
    ("hr-seek", "yes"),
    ("target-colorspace-hint", "auto"),
    ("audio-pitch-correction", "yes"),
    ("audio-client-name", "Terso"),
    ("volume-max", "100"),
    ("sid", "no"),
    // A picture anything can open, whatever the film was made for.
    ("screenshot-high-bit-depth", "no"),
    ("screenshot-tag-colorspace", "no"),
    ("screenshot-png-compression", "3"),
];

/// A film to open. It is shown at `start`, paused, and nothing is heard first.
#[derive(Debug, Deserialize)]
pub struct Opening {
    path: String,
    start: f64,
    gain: f64,
    muted: bool,
    rate: f64,
    /// Of the picture, as far as the page could find out. They decide which chip
    /// draws it, which has to be settled before libmpv sees the film.
    width: Option<f64>,
    height: Option<f64>,
    transfer: Option<String>,
    look: Look,
}

/// Everything the page may ask of a film that is open.
#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "do", rename_all = "camelCase")]
pub enum Order {
    Play,
    Pause,
    Seek {
        to: f64,
    },
    Volume {
        gain: f64,
    },
    Mute {
        muted: bool,
    },
    Rate {
        rate: f64,
    },
    /// By its number in the file. None switches the kind off.
    Track {
        kind: Kind,
        stream: Option<u32>,
    },
    /// One gain for each band, in decibels.
    Equalizer {
        bands: [f64; 5],
    },
    Look(Look),
    /// Begin again at the end, by itself.
    Loop {
        on: bool,
    },
    /// Subtitles from a file of their own, which libmpv is to draw.
    SubtitleFile {
        path: String,
        encoding: Encoding,
    },
    /// Of the ones libmpv draws.
    SubtitleView {
        shown: bool,
        /// Seconds later than the file says.
        delay: f64,
        /// How much of the window's height they step up by.
        lift: f64,
    },
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Audio,
    Subtitle,
}

/// Where playback is. The whole of it is sent each time, so a message that was
/// missed is put right by the next.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Playing {
    paused: bool,
    time: f64,
    duration: f64,
    buffered: f64,
    /// Waiting for the disk.
    waiting: bool,
    ended: bool,
    /// How many times a picture has come up after opening or seeking. A seek that
    /// is refused counts as well: it is answered by where the film still is.
    arrivals: u64,
    /// What is left of the window round the picture.
    bars: Bars,
}

/// In real pixels.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Bars {
    left: i64,
    top: i64,
    right: i64,
    bottom: i64,
}

/// A stream in the file, for a page that could not find out by itself.
#[derive(Debug, PartialEq, Serialize)]
pub struct Track {
    stream: u64,
    kind: String,
    codec: String,
    language: Option<String>,
    title: Option<String>,
    default: bool,
    forced: bool,
    channels: Option<u64>,
    width: Option<u64>,
    height: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct Opened {
    playing: Playing,
    tracks: Vec<Track>,
}

/// What the page hears. `session` is the film it is about, by the page's number.
#[derive(Clone, Serialize)]
struct Said {
    session: u64,
    playing: Option<Playing>,
    /// It was playing, and then could not go on.
    failed: Option<String>,
}

type Answer = oneshot::Sender<Result<Opened, String>>;
type Captured = oneshot::Sender<Result<(), String>>;

enum Message {
    Open(u64, Opening, Answer),
    Order(u64, Order),
    Capture(u64, Captured),
    Close(u64),
    Place(Insets),
    /// From the libmpv of this number. One that was let go can still be talking.
    Heard(u64, Event),
}

pub struct Films {
    messages: Mutex<Sender<Message>>,
}

impl Films {
    fn leave(&self, message: Message) {
        let messages = self
            .messages
            .lock()
            .unwrap_or_else(|held| held.into_inner());
        // Nobody is listening only when the program is closing.
        let _ = messages.send(message);
    }
}

/// Make room for a picture under the page. Libmpv itself is not opened until
/// there is a film, so somebody who only plays music never pays for it.
pub fn attach(window: &WebviewWindow) -> Films {
    let host = window
        .hwnd()
        .map_err(|err| err.to_string())
        .and_then(|parent| Host::new(parent.0));
    if let Ok(host) = host.clone() {
        window.on_window_event(move |event| {
            if matches!(
                event,
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }
            ) {
                host.fit();
            }
        });
    }

    let (sender, messages) = channel();
    let stage = Stage {
        app: window.app_handle().clone(),
        page: window.as_ref().clone(),
        host,
        sender: sender.clone(),
        notes: window
            .app_handle()
            .path()
            .app_log_dir()
            .ok()
            .map(|dir| dir.join("films.log")),
        engine: None,
        engines: 0,
        session: 0,
        film: None,
        opening: None,
        open: false,
        complaints: 0,
        playing: Playing::default(),
        told: Instant::now(),
        sound: Sound::default(),
        audible: false,
        look: None,
    };
    std::thread::spawn(move || stage.run(&messages));
    Films {
        messages: Mutex::new(sender),
    }
}

/// Open a film and answer once its first picture is up, or say why there is none.
#[tauri::command]
pub async fn film_open(
    films: State<'_, Films>,
    session: u64,
    film: Opening,
) -> Result<Opened, String> {
    let (answer, answered) = oneshot::channel();
    films.leave(Message::Open(session, film, answer));
    answered
        .await
        .unwrap_or_else(|_| Err("another film was opened first".into()))
}

#[tauri::command]
pub fn film_order(films: State<'_, Films>, session: u64, order: Order) {
    films.leave(Message::Order(session, order));
}

/// Save the picture that is showing, and answer once it is on the disk.
#[tauri::command]
pub async fn film_capture(films: State<'_, Films>, session: u64) -> Result<(), String> {
    let (answer, answered) = oneshot::channel();
    films.leave(Message::Capture(session, answer));
    answered
        .await
        .unwrap_or_else(|_| Err("no film is open".into()))
}

#[tauri::command]
pub fn film_place(films: State<'_, Films>, insets: Insets) {
    films.leave(Message::Place(insets));
}

#[tauri::command]
pub fn film_close(films: State<'_, Films>, session: u64) {
    films.leave(Message::Close(session));
}

/// Libmpv, running, and how it draws on this machine.
struct Engine {
    mpv: Arc<Mpv>,
    /// Which one this is, counted from the first.
    number: u64,
    drawing: Drawing,
    /// What to change for a heavy film and what to change back. Empty where a
    /// strong chip draws.
    light: Vec<Setting>,
    drawing_light: bool,
    /// The sound filters are in place, and only have to be adjusted.
    filtered: bool,
}

struct Setting {
    name: String,
    light: String,
    full: String,
}

struct Waiting {
    answer: Answer,
    until: Instant,
}

/// The thread that owns everything.
struct Stage {
    app: AppHandle,
    page: Webview,
    host: Result<Host, String>,
    sender: Sender<Message>,
    notes: Option<PathBuf>,
    engine: Option<Engine>,
    engines: u64,
    /// The last film asked for. The page's numbers only go up, so a message
    /// about an earlier one is late and is dropped.
    session: u64,
    /// The same film as libmpv counts them.
    film: Option<i64>,
    /// Until the first picture is up.
    opening: Option<Waiting>,
    /// After it.
    open: bool,
    complaints: u32,
    playing: Playing,
    told: Instant,
    sound: Sound,
    /// The film has sound to play on with when its picture is put away.
    audible: bool,
    look: Option<Look>,
}

impl Stage {
    fn run(mut self, messages: &Receiver<Message>) {
        loop {
            let next = match &self.opening {
                None => messages.recv().map_err(|_| RecvTimeoutError::Disconnected),
                Some(waiting) => {
                    messages.recv_timeout(waiting.until.saturating_duration_since(Instant::now()))
                }
            };
            match next {
                Ok(Message::Open(session, film, answer)) => self.open(session, &film, answer),
                Ok(Message::Order(session, order)) => {
                    if session == self.session && self.open {
                        self.obey(&order);
                    }
                }
                Ok(Message::Capture(session, answer)) => {
                    if session == self.session && self.open {
                        self.capture(answer);
                    }
                }
                Ok(Message::Close(session)) => {
                    if session == self.session {
                        self.close();
                    }
                }
                Ok(Message::Place(insets)) => {
                    if let Ok(host) = &self.host {
                        host.place(insets);
                    }
                }
                Ok(Message::Heard(number, event)) => {
                    if self.engine.as_ref().is_some_and(|now| now.number == number) {
                        self.hear(event);
                    }
                }
                Err(RecvTimeoutError::Timeout) => self.refuse("no picture came up in time"),
                Err(RecvTimeoutError::Disconnected) => break,
            }
        }
    }

    fn open(&mut self, session: u64, film: &Opening, answer: Answer) {
        if session <= self.session {
            return;
        }
        self.session = session;
        self.film = None;
        self.open = false;
        self.complaints = 0;
        // Dropping the one before answers it: another film was opened first.
        self.opening = Some(Waiting {
            answer,
            until: Instant::now() + PATIENCE,
        });
        if let Err(err) = self.begin(film) {
            self.refuse(&err);
        }
    }

    fn begin(&mut self, film: &Opening) -> Result<(), String> {
        let path = Path::new(&film.path);
        // Libmpv reads much more than files from a name. Only a file is one here.
        if !path.is_absolute() || !path.is_file() {
            return Err("not a file on this computer".into());
        }
        let host = self.host.as_ref().map_err(Clone::clone)?;
        let demanding = heavy(
            film.width.unwrap_or_default(),
            film.height.unwrap_or_default(),
            film.transfer.as_deref().unwrap_or_default(),
        );
        // The chip is chosen when libmpv starts, so another one means another.
        let drawing = graphics::choose(host.parent(), demanding);
        if self
            .engine
            .as_ref()
            .is_some_and(|now| now.drawing != drawing)
        {
            if let Some(before) = self.engine.take() {
                let _ = before.mpv.command(&["quit"]);
            }
        }
        if self.engine.is_none() {
            self.engine = Some(self.start(drawing)?);
        }
        self.sound.set_gain(film.gain);
        self.sound.set_bands([0.0; 5]);
        self.playing = Playing::default();
        self.look = Some(film.look.clone());
        self.audible = false;

        if let Ok(host) = &self.host {
            host.fit();
            host.show(true);
        }
        self.see_through(true);

        let Some(engine) = &mut self.engine else {
            return Err("libmpv is not running".into());
        };
        engine.filtered = false;
        engine.mpv.set("af", "")?;
        engine.hear_at(&self.sound)?;
        engine.mpv.set("pause", "yes")?;
        engine.mpv.set("mute", yes(film.muted))?;
        engine.mpv.set("speed", &rate(film.rate))?;
        engine.mpv.set("vid", "auto")?;
        engine.mpv.set("loop-file", "no")?;
        engine.mpv.set("sub-delay", "0")?;
        engine.mpv.set("sub-pos", "100")?;
        engine.mpv.set("sub-visibility", "yes")?;
        engine.wear(&film.look)?;

        // The first sound in the file, which is the one the page ticks.
        let options = format!("start={:.3},aid=1,sid=no", seconds(film.start));
        engine
            .mpv
            .command(&["loadfile", &film.path, "replace", "-1", &options])?;
        // It is the only thing in the playlist, and this is its number.
        let number = engine.mpv.get("playlist/0/id");
        self.film = number.and_then(|number| number.parse().ok());
        Ok(())
    }

    fn start(&mut self, drawing: Drawing) -> Result<Engine, String> {
        let host = self.host.as_ref().map_err(Clone::clone)?;
        let mpv = Mpv::open(&library(&self.app))?;

        mpv.option("wid", &host.id())?;
        for (name, value) in OPTIONS {
            // An option this build does not have is not a reason to stop.
            if let Err(err) = mpv.option(name, value) {
                self.note(&err);
            }
        }
        if let Some(chip) = &drawing.chip {
            mpv.option("d3d11-adapter", chip)?;
        }
        mpv.start()?;
        for name in WATCHED {
            mpv.observe(name)?;
        }

        let light = if drawing.sparing {
            lighter(&mpv)
        } else {
            Vec::new()
        };
        self.note(&format!(
            "{} draws on {}{}",
            mpv.get("mpv-version").unwrap_or_default(),
            drawing.chip.as_deref().unwrap_or("the chip Windows chose"),
            if drawing.sparing {
                ", 4K and HDR more simply"
            } else {
                ""
            },
        ));

        self.engines += 1;
        let number = self.engines;
        let mpv = Arc::new(mpv);
        let (ears, sender) = (mpv.clone(), self.sender.clone());
        std::thread::spawn(move || loop {
            let Some(event) = ears.wait() else { continue };
            let last = matches!(event, Event::Shutdown);
            if sender.send(Message::Heard(number, event)).is_err() || last {
                break;
            }
        });
        Ok(Engine {
            mpv,
            number,
            drawing,
            light,
            drawing_light: false,
            filtered: false,
        })
    }

    fn obey(&mut self, order: &Order) {
        let Some(engine) = &mut self.engine else {
            return;
        };
        let mpv = engine.mpv.clone();
        let done = match order {
            // At the end of a film, play means from the beginning.
            Order::Play if self.playing.ended => mpv
                .command(&["seek", "0", "absolute+exact"])
                .and_then(|()| mpv.set("pause", "no")),
            Order::Play => mpv.set("pause", "no"),
            Order::Pause => mpv.set("pause", "yes"),
            Order::Seek { to } => {
                // Libmpv takes this order for any film, and then says nothing
                // about the ones it cannot move in.
                let sought = if mpv.get("seekable").as_deref() == Some("no") {
                    Err("this film cannot be sought in".into())
                } else {
                    mpv.command(&["seek", &format!("{:.3}", seconds(*to)), "absolute+exact"])
                };
                if sought.is_err() {
                    self.arrive();
                }
                sought
            }
            Order::Volume { gain } => {
                self.sound.set_gain(*gain);
                engine.hear_at(&self.sound)
            }
            Order::Equalizer { bands } => {
                self.sound.set_bands(*bands);
                engine.hear_at(&self.sound)
            }
            Order::Mute { muted } => mpv.set("mute", yes(*muted)),
            Order::Rate { rate: wanted } => mpv.set("speed", &rate(*wanted)),
            Order::Track { kind, stream } => {
                let (property, name) = match kind {
                    Kind::Audio => ("aid", "audio"),
                    Kind::Subtitle => ("sid", "sub"),
                };
                let list = track_list(&mpv);
                match stream.map(|stream| track_id(&list, name, stream)) {
                    None => mpv.set(property, "no"),
                    Some(Some(id)) => mpv.set(property, &id.to_string()),
                    Some(None) => Err(format!("no such {name} track")),
                }
            }
            Order::Look(look) => {
                let worn = engine.wear(look);
                self.look = Some(look.clone());
                self.put_away();
                worn
            }
            Order::Loop { on } => mpv.set("loop-file", if *on { "inf" } else { "no" }),
            Order::SubtitleFile { path, encoding } => {
                subtitle::allowed(Path::new(path)).and_then(|()| {
                    // Given again, it would be listed twice. There may be none.
                    for id in added(&track_list(&mpv)) {
                        mpv.command(&["sub-remove", &id.to_string()])?;
                    }
                    mpv.set("sub-codepage", encoding.name())?;
                    mpv.command(&["sub-add", path, "select"])
                })
            }
            Order::SubtitleView { shown, delay, lift } => {
                let delay = if delay.is_finite() { *delay } else { 0.0 };
                let lift = if lift.is_finite() { *lift } else { 0.0 };
                mpv.set("sub-visibility", yes(*shown))
                    .and_then(|()| mpv.set("sub-delay", &format!("{delay:.3}")))
                    .and_then(|()| {
                        let place = 100.0 - lift.clamp(0.0, 0.5) * 100.0;
                        mpv.set("sub-pos", &format!("{place:.2}"))
                    })
            }
        };
        if let Err(err) = done {
            self.complain(&err);
        }
    }

    /// With music mode on, only the sound is wanted, and a picture nobody sees is
    /// neither decoded nor drawn. A film with no sound would be over at once.
    fn put_away(&mut self) {
        let Some(engine) = &self.engine else { return };
        let hidden = self.look.as_ref().is_some_and(|look| look.hidden);
        if let Ok(host) = &self.host {
            host.show(!hidden);
        }
        if self.audible {
            let wanted = if hidden { "no" } else { "auto" };
            if engine.mpv.get("vid").as_deref() == Some("no") || hidden {
                let _ = engine.mpv.set("vid", wanted);
            }
        }
    }

    /// Libmpv writes the file itself, which takes a second or two for 4K. The
    /// orders are not kept waiting for it.
    fn capture(&self, answer: Captured) {
        let Some(mpv) = self.engine.as_ref().map(|engine| engine.mpv.clone()) else {
            return;
        };
        let folder = self.app.path().download_dir();
        std::thread::spawn(move || {
            let saved = folder.map_err(|err| err.to_string()).and_then(|folder| {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default();
                let file = folder.join(format!("terso-screenshot-{}.png", now.as_millis()));
                mpv.command(&["screenshot-to-file", &file.to_string_lossy(), "video"])
            });
            let _ = answer.send(saved);
        });
    }

    /// Note one of the things that can happen many times in a film.
    fn complain(&mut self, line: &str) {
        if self.complaints < COMPLAINTS && !line.is_empty() {
            self.complaints += 1;
            self.note(line);
        }
    }

    fn hear(&mut self, event: Event) {
        match event {
            Event::Log(line) => self.complain(line.trim()),
            // What is left is about one film, and only this one's is news.
            Event::Restarted(film)
            | Event::Changed(film, ..)
            | Event::Ended(film)
            | Event::Failed(film, _)
                if Some(film) != self.film => {}
            Event::Restarted(_) => self.arrive(),
            Event::Changed(_, name, value) => self.learn(&name, value.as_deref()),
            Event::Ended(_) if self.opening.is_some() => self.refuse("there was nothing in it"),
            Event::Ended(_) => {
                self.playing.ended = true;
                self.tell();
            }
            Event::Failed(_, why) => self.fail(&why),
            // Nobody asked it to stop, so the next film starts a new one.
            Event::Shutdown => {
                self.engine = None;
                self.fail("libmpv stopped by itself");
            }
        }
    }

    /// The answer to an order to open or to seek.
    fn arrive(&mut self) {
        self.playing.arrivals += 1;
        if self.opening.is_some() {
            self.arrived();
        } else if self.open {
            self.catch_up();
            self.tell();
        }
    }

    /// Something is ready to be seen or heard. Whether it is a picture is the
    /// question: a film whose picture cannot be decoded plays on as sound.
    fn arrived(&mut self) {
        let Some(mpv) = self.engine.as_ref().map(|engine| engine.mpv.clone()) else {
            return;
        };
        if mpv.get("vo-configured").as_deref() != Some("yes") {
            self.refuse("the picture could not be decoded");
            return;
        }
        let list = track_list(&mpv);
        self.audible = list.iter().any(|track| track["type"] == "audio");
        self.catch_up();
        self.open = true;
        self.put_away();
        if let Some(waiting) = self.opening.take() {
            let _ = waiting.answer.send(Ok(Opened {
                playing: self.playing.clone(),
                tracks: tracks(&list),
            }));
        }
    }

    /// Ask for everything now. The news of a change can come after the picture
    /// it is about, and by then the page would have been told the old place.
    fn catch_up(&mut self) {
        let Some(mpv) = self.engine.as_ref().map(|engine| engine.mpv.clone()) else {
            return;
        };
        for name in WATCHED {
            self.take(name, mpv.get(name).as_deref());
        }
    }

    fn learn(&mut self, name: &str, value: Option<&str>) {
        if name.starts_with("video-params/") {
            self.draw_as_it_deserves();
            return;
        }
        let before = self.playing.clone();
        self.take(name, value);
        let only_time = name == "time-pos" || name == "demuxer-cache-time";
        if !self.open || self.playing == before || (only_time && self.told.elapsed() < TELL_TIME) {
            return;
        }
        self.tell();
    }

    fn take(&mut self, name: &str, value: Option<&str>) {
        let on = value == Some("yes");
        // No value is not a zero: between two places there is no position.
        let number = value.and_then(|value| value.parse().ok());
        let playing = &mut self.playing;
        match name {
            "pause" => playing.paused = on,
            "paused-for-cache" => playing.waiting = on,
            "eof-reached" => playing.ended = on,
            "time-pos" => playing.time = number.unwrap_or(playing.time),
            "duration" => playing.duration = number.unwrap_or(playing.duration),
            "osd-dimensions" => {
                if let Some(bars) = value.and_then(bars) {
                    playing.bars = bars;
                }
            }
            "demuxer-cache-time" => playing.buffered = number.unwrap_or(playing.buffered),
            _ => {}
        }
    }

    fn draw_as_it_deserves(&mut self) {
        let Some(engine) = &mut self.engine else {
            return;
        };
        let number = |name| engine.mpv.get(name).and_then(|value| value.parse().ok());
        let (Some(width), Some(height)) = (number("video-params/w"), number("video-params/h"))
        else {
            return;
        };
        let gamma = engine.mpv.get("video-params/gamma").unwrap_or_default();
        let light = heavy(width, height, &gamma);
        if light == engine.drawing_light {
            return;
        }
        engine.drawing_light = light;
        for setting in &engine.light {
            let value = if light { &setting.light } else { &setting.full };
            let _ = engine.mpv.set(&setting.name, value);
        }
    }

    fn tell(&mut self) {
        self.told = Instant::now();
        self.say(Some(self.playing.clone()), None);
    }

    fn say(&self, playing: Option<Playing>, failed: Option<String>) {
        let said = Said {
            session: self.session,
            playing,
            failed,
        };
        let _ = self.app.emit("cadence://film", said);
    }

    fn fail(&mut self, why: &str) {
        if self.opening.is_some() {
            self.refuse(why);
        } else if self.open {
            self.note(&format!("stopped while playing: {why}"));
            self.close();
            self.say(None, Some(why.into()));
        }
    }

    /// This film will not play here. The page takes it to the other engine.
    fn refuse(&mut self, why: &str) {
        self.note(&format!("handed to the other engine: {why}"));
        let waiting = self.opening.take();
        self.close();
        if let Some(waiting) = waiting {
            let _ = waiting.answer.send(Err(why.into()));
        }
    }

    fn close(&mut self) {
        self.film = None;
        self.opening = None;
        self.open = false;
        // The page is solid again before the picture goes from under it.
        self.see_through(false);
        if let Some(engine) = &self.engine {
            let _ = engine.mpv.command(&["stop"]);
        }
        if let Ok(host) = &self.host {
            host.show(false);
        }
    }

    fn see_through(&self, on: bool) {
        let Color(red, green, blue, _) = GROUND;
        let colour = if on {
            Color(red, green, blue, 0)
        } else {
            GROUND
        };
        if let Err(err) = self.page.set_background_color(Some(colour)) {
            self.note(&err.to_string());
        }
    }

    /// Kept beside the webview's own files, because a window has no console to
    /// say it in.
    fn note(&self, line: &str) {
        eprintln!("film: {line}");
        let Some(path) = &self.notes else { return };
        if let Err(err) = write_note(path, line) {
            eprintln!("film: no notes kept: {err}");
        }
    }
}

impl Engine {
    fn wear(&self, look: &Look) -> Result<(), String> {
        for (name, value) in look.settings() {
            self.mpv.set(name, &value)?;
        }
        Ok(())
    }

    fn hear_at(&mut self, sound: &Sound) -> Result<(), String> {
        self.mpv.set("volume", &sound.volume())?;
        if self.filtered {
            for adjustment in sound.adjustments() {
                self.mpv
                    .command(&adjustment.each_ref().map(String::as_str))?;
            }
        } else if sound.needs_filters() {
            self.mpv.set("af", &sound.filters())?;
            self.filtered = true;
        }
        Ok(())
    }
}

fn write_note(path: &Path, line: &str) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let long = std::fs::metadata(path).is_ok_and(|about| about.len() > NOTES_LIMIT);
    let mut file = if long {
        File::create(path)?
    } else {
        OpenOptions::new().create(true).append(true).open(path)?
    };
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    writeln!(file, "{} {line}", now.as_secs())
}

/// Beside the program where it is installed, in the source while it is worked on.
fn library(app: &AppHandle) -> PathBuf {
    const PLACE: &str = "libmpv/libmpv-2.dll";
    let installed = app.path().resource_dir().map(|dir| dir.join(PLACE));
    match installed {
        Ok(path) if path.is_file() || !cfg!(debug_assertions) => path,
        _ => Path::new(env!("CARGO_MANIFEST_DIR")).join(PLACE),
    }
}

/// What libmpv itself calls its fast way of drawing, next to how it draws now.
fn lighter(mpv: &Mpv) -> Vec<Setting> {
    let profiles: Value = mpv
        .get("profile-list")
        .and_then(|list| serde_json::from_str(&list).ok())
        .unwrap_or_default();
    fast_options(&profiles)
        .into_iter()
        .filter_map(|(name, light)| {
            let full = mpv.get(&format!("options/{name}"))?;
            Some(Setting { name, light, full })
        })
        .collect()
}

fn fast_options(profiles: &Value) -> Vec<(String, String)> {
    let all = profiles.as_array().map(Vec::as_slice).unwrap_or_default();
    all.iter()
        .filter(|profile| profile["name"] == "fast")
        .filter_map(|profile| profile["options"].as_array())
        .flatten()
        .filter_map(|option| {
            Some((
                option["key"].as_str()?.to_owned(),
                option["value"].as_str()?.to_owned(),
            ))
        })
        .collect()
}

fn track_list(mpv: &Mpv) -> Vec<Value> {
    mpv.get("track-list")
        .and_then(|list| serde_json::from_str(&list).ok())
        .unwrap_or_default()
}

/// Libmpv counts each kind of track from one. The page knows a track by its
/// number in the file, as ffprobe does.
fn track_id(list: &[Value], kind: &str, stream: u32) -> Option<i64> {
    list.iter()
        .find(|track| {
            track["type"] == kind && track["external"] != true && track["ff-index"] == stream
        })?
        .get("id")?
        .as_i64()
}

/// The subtitles that came from files of their own.
fn added(list: &[Value]) -> Vec<i64> {
    list.iter()
        .filter(|track| track["type"] == "sub" && track["external"] == true)
        .filter_map(|track| track["id"].as_i64())
        .collect()
}

/// Past the edge of the window there is nothing left of it.
fn bars(dimensions: &str) -> Option<Bars> {
    let of: Value = serde_json::from_str(dimensions).ok()?;
    let side = |name: &str| of[name].as_i64().map(|length| length.max(0));
    Some(Bars {
        left: side("ml")?,
        top: side("mt")?,
        right: side("mr")?,
        bottom: side("mb")?,
    })
}

fn tracks(list: &[Value]) -> Vec<Track> {
    let words = |value: &Value| value.as_str().map(str::to_owned);
    list.iter()
        // A sleeve is not a picture to watch.
        .filter(|track| track["external"] != true && track["albumart"] != true)
        .filter_map(|track| {
            Some(Track {
                stream: track["ff-index"].as_u64()?,
                kind: match track["type"].as_str()? {
                    "sub" => "subtitle".into(),
                    kind => kind.into(),
                },
                codec: words(&track["codec"]).unwrap_or_else(|| "unknown".into()),
                language: words(&track["lang"]),
                title: words(&track["title"]),
                default: track["default"] == true,
                forced: track["forced"] == true,
                channels: track["demux-channel-count"].as_u64(),
                width: track["demux-w"].as_u64(),
                height: track["demux-h"].as_u64(),
            })
        })
        .collect()
}

fn yes(on: bool) -> &'static str {
    if on {
        "yes"
    } else {
        "no"
    }
}

fn seconds(value: f64) -> f64 {
    if value.is_finite() {
        value.max(0.0)
    } else {
        0.0
    }
}

fn rate(value: f64) -> String {
    let value = if value.is_finite() { value } else { 1.0 };
    format!("{:.3}", value.clamp(0.1, 10.0))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn order(from: Value) -> Result<Order, serde_json::Error> {
        serde_json::from_value(from)
    }

    #[test]
    fn the_page_speaks_in_orders() {
        assert_eq!(order(json!({"do": "play"})).unwrap(), Order::Play);
        assert_eq!(
            order(json!({"do": "seek", "to": 12.5})).unwrap(),
            Order::Seek { to: 12.5 }
        );
        assert_eq!(
            order(json!({"do": "track", "kind": "subtitle", "stream": null})).unwrap(),
            Order::Track {
                kind: Kind::Subtitle,
                stream: None
            }
        );
    }

    #[test]
    fn nothing_else_gets_through() {
        for raw in [
            json!({"do": "run", "args": ["cmd"]}),
            json!({"do": "seek", "to": "10; run cmd"}),
            json!({"do": "track", "kind": "vid", "stream": 1}),
            json!({"do": "equalizer", "bands": [1, 2]}),
            json!({"do": "look", "fill": true}),
            json!({"do": "subtitleFile", "path": "C:\\a.ass", "encoding": "+cp1256:x"}),
            json!(["loadfile", "x"]),
        ] {
            assert!(order(raw.clone()).is_err(), "{raw}");
        }
    }

    #[test]
    fn what_keeps_it_to_itself_stays_off() {
        for name in ["config", "load-scripts", "ytdl", "access-references"] {
            assert!(OPTIONS.contains(&(name, "no")), "{name}");
        }
    }

    #[test]
    fn odd_numbers_become_ordinary_ones() {
        assert_eq!(seconds(-3.0), 0.0);
        assert_eq!(seconds(f64::NAN), 0.0);
        assert_eq!(rate(f64::INFINITY), "1.000");
        assert_eq!(rate(1.75), "1.750");
        assert_eq!(rate(0.0), "0.100");
    }

    fn film() -> Vec<Value> {
        vec![
            json!({"type": "video", "id": 1, "ff-index": 0, "codec": "hevc", "demux-w": 3840, "demux-h": 2160}),
            json!({"type": "audio", "id": 1, "ff-index": 1, "codec": "eac3", "lang": "eng", "demux-channel-count": 6}),
            json!({"type": "audio", "id": 2, "ff-index": 2, "codec": "aac"}),
            json!({"type": "sub", "id": 1, "ff-index": 0, "external": true, "codec": "subrip"}),
            json!({"type": "sub", "id": 2, "ff-index": 3, "codec": "ass", "default": true}),
        ]
    }

    #[test]
    fn a_track_is_found_by_its_number_in_the_file() {
        assert_eq!(track_id(&film(), "audio", 2), Some(2));
        assert_eq!(track_id(&film(), "sub", 3), Some(2));
        // A file beside the film is numbered from nought as well.
        assert_eq!(track_id(&film(), "sub", 0), None);
        assert_eq!(track_id(&film(), "audio", 9), None);
    }

    #[test]
    fn a_file_of_subtitles_is_told_from_the_films_own() {
        assert_eq!(added(&film()), [1]);
    }

    #[test]
    fn bars_are_what_the_picture_leaves() {
        let told = bars(r#"{"w":1280,"h":800,"ml":0,"mt":40,"mr":-12,"mb":40}"#).unwrap();
        assert_eq!(
            (told.left, told.top, told.right, told.bottom),
            (0, 40, 0, 40)
        );
        assert!(bars("").is_none());
    }

    #[test]
    fn tracks_are_told_as_the_page_knows_them() {
        let told = tracks(&film());
        assert_eq!(told.len(), 4);
        assert_eq!(told[1].channels, Some(6));
        assert_eq!(told[1].language.as_deref(), Some("eng"));
        assert_eq!((told[3].kind.as_str(), told[3].stream), ("subtitle", 3));
    }

    #[test]
    fn the_light_settings_are_libmpvs_own() {
        let profiles = json!([
            {"name": "high-quality", "options": [{"key": "scale", "value": "ewa"}]},
            {"name": "fast", "options": [{"key": "scale", "value": "bilinear"}, {"key": "dither", "value": "no"}]},
        ]);
        assert_eq!(
            fast_options(&profiles),
            [("scale", "bilinear"), ("dither", "no")].map(|(a, b)| (a.to_owned(), b.to_owned()))
        );
        assert!(fast_options(&Value::Null).is_empty());
    }
}
