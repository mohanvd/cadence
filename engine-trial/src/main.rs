#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Cadence, playing through libmpv: a trial of the engine and nothing else.
//!
//! The question is whether a picture drawn by libmpv can sit underneath a page
//! drawn by WebView2, in a frameless window like Cadence's, without flicker and
//! without either getting in the other's way. If it can, this becomes the
//! player's engine. If it cannot, this folder is deleted and nothing was lost.

mod check;
mod host;
mod mpv;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use tauri::{
    window::Color, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

use check::{Marks, Report};
use host::Host;
use mpv::{Event, Mpv};

/// What the page is told about as it changes.
const WATCHED: &[&str] = &[
    "pause",
    "time-pos",
    "duration",
    "speed",
    "volume",
    "mute",
    "aid",
    "sid",
    "track-list",
    "media-title",
    "path",
    "hwdec-current",
    "current-tracks/video/codec",
    "video-params/w",
    "video-params/h",
    "video-params/gamma",
    "video-params/pixelformat",
    "frame-drop-count",
    "eof-reached",
    "chapter-list",
];

/// How many times a picture has appeared after a load or a seek, for whoever is
/// waiting for the next one.
#[derive(Default)]
pub struct Signals {
    count: Mutex<u64>,
    changed: Condvar,
}

impl Signals {
    pub fn restarts(&self) -> u64 {
        *self.count.lock().unwrap_or_else(|held| held.into_inner())
    }

    fn bump(&self) {
        *self.count.lock().unwrap_or_else(|held| held.into_inner()) += 1;
        self.changed.notify_all();
    }

    /// True once there has been one more than `seen`.
    pub fn wait_past(&self, seen: u64, patience: Duration) -> bool {
        let until = Instant::now() + patience;
        let mut count = self.count.lock().unwrap_or_else(|held| held.into_inner());
        while *count <= seen {
            let Some(left) = until.checked_duration_since(Instant::now()) else {
                return false;
            };
            count = self
                .changed
                .wait_timeout(count, left)
                .unwrap_or_else(|held| held.into_inner())
                .0;
        }
        true
    }
}

struct Engine {
    mpv: Arc<Mpv>,
    signals: Arc<Signals>,
    host: Host,
}

/// Empty until libmpv has started, which happens off the main thread.
type Slot = Arc<OnceLock<Result<Engine, String>>>;

fn engine(slot: &Slot) -> Result<&Engine, String> {
    match slot.get() {
        Some(Ok(engine)) => Ok(engine),
        Some(Err(err)) => Err(err.clone()),
        None => Err("still starting".into()),
    }
}

#[tauri::command]
fn mpv_command(slot: State<'_, Slot>, args: Vec<String>) -> Result<(), String> {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    engine(&slot)?.mpv.command(&args)
}

#[tauri::command]
fn mpv_set(slot: State<'_, Slot>, name: String, value: String) -> Result<(), String> {
    engine(&slot)?.mpv.set(&name, &value)
}

/// Whether the engine is up. The page asks once, in case it was listening too late.
#[tauri::command]
fn engine_state(slot: State<'_, Slot>) -> Result<bool, String> {
    match slot.get() {
        Some(Ok(_)) => Ok(true),
        Some(Err(err)) => Err(err.clone()),
        None => Ok(false),
    }
}

#[tauri::command]
async fn run_check(slot: State<'_, Slot>, window: WebviewWindow) -> Result<Report, String> {
    let slot = slot.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let engine = engine(&slot)?;
        Ok(check::run(
            &engine.mpv,
            &engine.signals,
            engine.host,
            &window,
            &Marks(None),
        ))
    })
    .await
    .map_err(|err| err.to_string())?
}

/// Beside the program when it is installed, in `lib` while it is being worked on.
fn library(app: &AppHandle) -> PathBuf {
    let name = "libmpv-2.dll";
    let beside = std::env::current_exe()
        .ok()
        .and_then(|exe| Some(exe.parent()?.join(name)));
    [
        app.path().resource_dir().ok().map(|dir| dir.join(name)),
        beside,
    ]
    .into_iter()
    .flatten()
    .find(|path| path.is_file())
    .unwrap_or_else(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("lib").join(name))
}

fn start(app: &AppHandle, host: Host) -> Result<Engine, String> {
    let mpv = Mpv::open(&library(app))?;
    for (name, value) in [
        ("wid", host.id().as_str()),
        // Nothing of mpv's own: no config file, no keys, no controls of its own.
        ("config", "no"),
        ("osc", "no"),
        ("osd-level", "0"),
        ("input-default-bindings", "no"),
        ("input-vo-keyboard", "no"),
        ("input-cursor", "no"),
        ("cursor-autohide", "no"),
        ("load-scripts", "no"),
        ("ytdl", "no"),
        ("idle", "yes"),
        ("force-window", "yes"),
        ("keep-open", "yes"),
        ("vo", "gpu-next"),
        ("gpu-api", "d3d11"),
        ("hwdec", "auto-safe"),
        ("hr-seek", "yes"),
        ("target-colorspace-hint", "auto"),
        ("sub-auto", "fuzzy"),
        ("audio-client-name", "Cadence Engine Trial"),
    ] {
        // An option this build does not have is not a reason to stop.
        if let Err(err) = mpv.option(name, value) {
            eprintln!("option {err}");
        }
    }
    mpv.start()?;
    for name in WATCHED {
        let _ = mpv.observe(name);
    }

    let mpv = Arc::new(mpv);
    let signals = Arc::new(Signals::default());
    {
        let (mpv, signals, app) = (mpv.clone(), signals.clone(), app.clone());
        std::thread::spawn(move || loop {
            match mpv.wait() {
                Some(Event::Shutdown) => break,
                Some(Event::Restarted) => signals.bump(),
                Some(Event::Loaded) => {
                    let _ = app.emit("loaded", ());
                }
                Some(Event::Changed(name, value)) => {
                    let _ = app.emit("changed", (name, value));
                }
                Some(Event::Ended(failure)) => {
                    let _ = app.emit("ended", failure);
                }
                Some(Event::Log(line)) => eprintln!("{line}"),
                None => {}
            }
        });
    }
    Ok(Engine { mpv, signals, host })
}

/// `--check <folder>` runs the questions by itself, leaves the answers there and
/// goes. It is how the build machine tries what it has just built.
struct Launch {
    film: Option<String>,
    check: Option<PathBuf>,
    layers: Layers,
}

/// Three ways of putting a page over a film.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Layers {
    /// An ordinary window. Only the page in it is see-through.
    Solid,
    /// The window is see-through as well, all the way to the desktop.
    Clear,
    /// As `Clear`, with libmpv's window straight inside ours.
    Direct,
}

fn launch() -> Launch {
    let mut out = Launch {
        film: None,
        check: None,
        layers: Layers::Solid,
    };
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--check" {
            out.check = args.next().map(PathBuf::from);
        } else if arg == "--layers" {
            out.layers = match args.next().as_deref() {
                Some("clear") => Layers::Clear,
                Some("direct") => Layers::Direct,
                _ => Layers::Solid,
            };
        } else {
            out.film = Some(arg);
        }
    }
    out
}

fn unattended(engine: &Engine, window: &WebviewWindow, film: Option<String>, dir: &Path) -> i32 {
    let first = engine.signals.restarts();
    let asked = Instant::now();
    if let Some(film) = film {
        let _ = engine.mpv.command(&["loadfile", &film]);
    }
    let report = if engine.signals.wait_past(first, Duration::from_secs(30)) {
        println!("first picture after {} ms", asked.elapsed().as_millis());
        check::run(
            &engine.mpv,
            &engine.signals,
            engine.host,
            window,
            &Marks(Some(dir)),
        )
    } else {
        Report {
            lines: Vec::new(),
            passed: false,
        }
    };
    let json = serde_json::to_vec_pretty(&report).unwrap_or_default();
    let _ = std::fs::write(dir.join("report.json"), json);
    i32::from(!report.passed)
}

fn main() {
    let slot: Slot = Arc::new(OnceLock::new());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(slot.clone())
        .invoke_handler(tauri::generate_handler![
            mpv_command,
            mpv_set,
            engine_state,
            run_check
        ])
        .setup(move |app| {
            let launch = launch();
            let layers = launch.layers;
            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("Cadence Engine Trial")
                    .inner_size(1280.0, 760.0)
                    .min_inner_size(640.0, 400.0)
                    .center()
                    .decorations(false)
                    .shadow(true)
                    .transparent(layers != Layers::Solid)
                    // No opacity at all: this is the page's own colour, under
                    // everything it draws and over the film.
                    .background_color(Color(14, 15, 17, 0))
                    .build()?;
            let parent = window.hwnd()?.0;
            let host = if layers == Layers::Direct {
                Host::none(parent)
            } else {
                Host::new(parent)?
            };
            window.on_window_event(move |event| {
                if matches!(
                    event,
                    WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. }
                ) {
                    host.fill();
                }
            });

            /* Off this thread. libmpv makes its own window inside the host, and
            Windows asks this thread's message loop about it, which has to be
            running to answer. */
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let started = start(&handle, host);
                if let Err(err) = &started {
                    eprintln!("{err}");
                }
                let _ = slot.set(started);
                let _ = handle.emit("started", ());

                match (engine(&slot), launch.check) {
                    (Ok(engine), Some(dir)) => {
                        // Long enough for the page to be up and drawing its controls.
                        std::thread::sleep(Duration::from_secs(4));
                        let code = unattended(engine, &window, launch.film, &dir);
                        handle.exit(code);
                    }
                    (Ok(engine), None) => {
                        if let Some(film) = launch.film {
                            let _ = engine.mpv.command(&["loadfile", &film]);
                        }
                    }
                    (Err(_), Some(_)) => handle.exit(2),
                    (Err(_), None) => {}
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the window could not be opened");
}
