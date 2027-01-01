//! libmpv, as much of it as this needs.
//!
//! The client API is small and has been stable for years: make a handle, set
//! options, start it, then send commands and read properties as text. Every
//! call here is safe from any thread, which is libmpv's own promise.

use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::path::Path;
use std::sync::atomic::{AtomicI64, Ordering};

use libloading::Library;

type Handle = *mut c_void;

#[repr(C)]
struct RawEvent {
    id: c_int,
    error: c_int,
    reply: u64,
    data: *mut c_void,
}

#[repr(C)]
struct RawProperty {
    name: *const c_char,
    format: c_int,
    data: *mut c_void,
}

#[repr(C)]
struct RawLog {
    prefix: *const c_char,
    level: *const c_char,
    text: *const c_char,
    log_level: c_int,
}

#[repr(C)]
struct RawStartFile {
    film: i64,
}

#[repr(C)]
struct RawEndFile {
    reason: c_int,
    error: c_int,
    film: i64,
}

const FORMAT_NONE: c_int = 0;
const FORMAT_STRING: c_int = 1;

/// Why a file stopped: it came to its end, or it could not be played further.
const ENDED: c_int = 0;
const ENDED_BY_ERROR: c_int = 4;

/// The events worth hearing about. The number is the film it is about, as
/// libmpv counts them: news of one film can arrive after the next was asked for.
#[derive(Debug, Clone)]
pub enum Event {
    Shutdown,
    /// The first frame after a load or a seek is on the screen.
    Restarted(i64),
    /// A property changed. `None` when it has no value just now.
    Changed(i64, String, Option<String>),
    /// The file came to its end and was put away.
    Ended(i64),
    /// The file stopped because it failed, and this is why.
    Failed(i64, String),
    Log(String),
}

struct Api {
    create: unsafe extern "C" fn() -> Handle,
    initialize: unsafe extern "C" fn(Handle) -> c_int,
    set_option: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int,
    set_property: unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int,
    get_property: unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char,
    observe: unsafe extern "C" fn(Handle, u64, *const c_char, c_int) -> c_int,
    command: unsafe extern "C" fn(Handle, *const *const c_char) -> c_int,
    wait_event: unsafe extern "C" fn(Handle, f64) -> *mut RawEvent,
    request_log: unsafe extern "C" fn(Handle, *const c_char) -> c_int,
    error_string: unsafe extern "C" fn(c_int) -> *const c_char,
    free: unsafe extern "C" fn(*mut c_void),
    destroy: unsafe extern "C" fn(Handle),
    /// Never dropped while the functions above are in use.
    _library: Library,
}

pub struct Mpv {
    api: Api,
    handle: Handle,
    /// The film that started last, which is the one later events are about.
    /// Only `wait` uses it.
    started: AtomicI64,
}

// SAFETY: libmpv's client API may be called from any thread at once. The one
// exception, `mpv_wait_event`, is called from a single thread in `film`.
unsafe impl Send for Mpv {}
unsafe impl Sync for Mpv {}

fn text(value: &str) -> CString {
    CString::new(value.replace('\0', "")).unwrap_or_default()
}

/// # Safety
/// `raw` is null or a C string that outlives the call.
unsafe fn read(raw: *const c_char) -> Option<String> {
    (!raw.is_null()).then(|| CStr::from_ptr(raw).to_string_lossy().into_owned())
}

impl Mpv {
    pub fn open(library: &Path) -> Result<Self, String> {
        // SAFETY: the names and signatures below are those of mpv's client.h.
        unsafe {
            let library = Library::new(library).map_err(|err| {
                // The error itself says which call failed, and its source why.
                let why = std::error::Error::source(&err).map(ToString::to_string);
                format!("{}: {}", library.display(), why.unwrap_or(err.to_string()))
            })?;
            macro_rules! symbol {
                ($name:literal) => {
                    *library
                        .get(concat!($name, "\0").as_bytes())
                        .map_err(|err| format!("{}: {err}", $name))?
                };
            }
            let api = Api {
                create: symbol!("mpv_create"),
                initialize: symbol!("mpv_initialize"),
                set_option: symbol!("mpv_set_option_string"),
                set_property: symbol!("mpv_set_property_string"),
                get_property: symbol!("mpv_get_property_string"),
                observe: symbol!("mpv_observe_property"),
                command: symbol!("mpv_command"),
                wait_event: symbol!("mpv_wait_event"),
                request_log: symbol!("mpv_request_log_messages"),
                error_string: symbol!("mpv_error_string"),
                free: symbol!("mpv_free"),
                destroy: symbol!("mpv_terminate_destroy"),
                _library: library,
            };
            let handle = (api.create)();
            if handle.is_null() {
                return Err("libmpv would not start".into());
            }
            Ok(Self {
                api,
                handle,
                started: AtomicI64::new(0),
            })
        }
    }

    fn check(&self, code: c_int) -> Result<(), String> {
        if code >= 0 {
            return Ok(());
        }
        Err(self.explain(code))
    }

    fn explain(&self, code: c_int) -> String {
        // SAFETY: returns a static string for every code.
        unsafe { read((self.api.error_string)(code)) }.unwrap_or_else(|| code.to_string())
    }

    pub fn option(&self, name: &str, value: &str) -> Result<(), String> {
        let (n, v) = (text(name), text(value));
        // SAFETY: both strings outlive the call.
        self.check(unsafe { (self.api.set_option)(self.handle, n.as_ptr(), v.as_ptr()) })
            .map_err(|err| format!("{name}={value}: {err}"))
    }

    pub fn start(&self) -> Result<(), String> {
        let level = text("warn");
        // SAFETY: the handle is live.
        unsafe {
            (self.api.request_log)(self.handle, level.as_ptr());
            self.check((self.api.initialize)(self.handle))
        }
    }

    pub fn set(&self, name: &str, value: &str) -> Result<(), String> {
        let (n, v) = (text(name), text(value));
        // SAFETY: both strings outlive the call.
        self.check(unsafe { (self.api.set_property)(self.handle, n.as_ptr(), v.as_ptr()) })
            .map_err(|err| format!("{name}={value}: {err}"))
    }

    /// A property as text. Lists and maps come back as JSON.
    pub fn get(&self, name: &str) -> Option<String> {
        let n = text(name);
        // SAFETY: the string returned is libmpv's, read once and handed back.
        unsafe {
            let raw = (self.api.get_property)(self.handle, n.as_ptr());
            let value = read(raw);
            if !raw.is_null() {
                (self.api.free)(raw.cast());
            }
            value
        }
    }

    pub fn observe(&self, name: &str) -> Result<(), String> {
        let n = text(name);
        // SAFETY: the name is copied by libmpv.
        self.check(unsafe { (self.api.observe)(self.handle, 0, n.as_ptr(), FORMAT_STRING) })
    }

    pub fn command(&self, args: &[&str]) -> Result<(), String> {
        let owned: Vec<CString> = args.iter().map(|arg| text(arg)).collect();
        let mut raw: Vec<*const c_char> = owned.iter().map(|arg| arg.as_ptr()).collect();
        raw.push(std::ptr::null());
        // SAFETY: a null-terminated list of strings that outlive the call.
        self.check(unsafe { (self.api.command)(self.handle, raw.as_ptr()) })
            .map_err(|err| format!("{}: {err}", args.join(" ")))
    }

    /// Wait for the next thing to happen. Only ever called from one thread.
    pub fn wait(&self) -> Option<Event> {
        // SAFETY: the event and what it points at stay valid until the next call
        // to this function, and everything is copied out before then.
        unsafe {
            let event = &*(self.api.wait_event)(self.handle, -1.0);
            let film = self.started.load(Ordering::Relaxed);
            match event.id {
                1 => Some(Event::Shutdown),
                2 => {
                    let log = &*(event.data as *const RawLog);
                    let _ = (log.level, log.log_level);
                    Some(Event::Log(format!(
                        "{}: {}",
                        read(log.prefix).unwrap_or_default(),
                        read(log.text).unwrap_or_default().trim_end()
                    )))
                }
                6 => {
                    let start = &*(event.data as *const RawStartFile);
                    self.started.store(start.film, Ordering::Relaxed);
                    None
                }
                7 => {
                    let end = &*(event.data as *const RawEndFile);
                    match end.reason {
                        ENDED => Some(Event::Ended(end.film)),
                        ENDED_BY_ERROR => Some(Event::Failed(end.film, self.explain(end.error))),
                        // Put away because it was told to.
                        _ => None,
                    }
                }
                21 => Some(Event::Restarted(film)),
                22 => {
                    let property = &*(event.data as *const RawProperty);
                    let value = if property.format == FORMAT_NONE || property.data.is_null() {
                        None
                    } else {
                        read(*(property.data as *const *const c_char))
                    };
                    Some(Event::Changed(film, read(property.name)?, value))
                }
                _ => {
                    let _ = (event.error, event.reply);
                    None
                }
            }
        }
    }
}

impl Drop for Mpv {
    fn drop(&mut self) {
        // SAFETY: nobody else holds the handle by now, the waiting thread included.
        unsafe { (self.api.destroy)(self.handle) };
    }
}
