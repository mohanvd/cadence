//! The window a film is drawn in.
//!
//! Terso's window holds two things, one over the other: this, at the bottom,
//! which belongs to libmpv, and the web page above it, which is see-through
//! where the picture goes. Windows puts the two together on the graphics card,
//! so the page never touches a frame of the film.

use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex};

use serde::Deserialize;
use windows_sys::Win32::Foundation::{HWND, RECT};
use windows_sys::Win32::Graphics::Gdi::{GetStockObject, BLACK_BRUSH};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, GetClientRect, RegisterClassW, SetWindowPos, ShowWindow,
    HWND_BOTTOM, SWP_NOACTIVATE, SW_HIDE, SW_SHOWNA, WNDCLASSW, WS_CHILD, WS_EX_NOPARENTNOTIFY,
};

/// How far the picture is from each edge of the window, in real pixels.
///
/// Distances rather than a size, so the picture can follow the window the moment
/// its size changes, without waiting for the page to measure itself again.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
pub struct Insets {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

/// Left, top, width and height of the picture in a window of this size. None
/// while there is no room for one, as in a minimised window.
fn placed(insets: Insets, width: i32, height: i32) -> Option<(i32, i32, i32, i32)> {
    let (left, top) = (insets.left.max(0), insets.top.max(0));
    let across = width - left - insets.right.max(0);
    let down = height - top - insets.bottom.max(0);
    (across > 0 && down > 0).then_some((left, top, across, down))
}

/// Window handles, kept as numbers so they can cross threads.
#[derive(Clone)]
pub struct Host {
    parent: isize,
    window: isize,
    insets: Arc<Mutex<Insets>>,
}

impl Host {
    /// Made on the thread that owns the parent, which is the one with a message
    /// loop. Hidden until there is a film.
    pub fn new(parent: HWND) -> Result<Self, String> {
        let class: Vec<u16> = "CadenceVideoHost\0".encode_utf16().collect();
        // SAFETY: plain window creation, with a class and a parent that are live.
        unsafe {
            let instance = GetModuleHandleW(null());
            RegisterClassW(&WNDCLASSW {
                style: 0,
                lpfnWndProc: Some(DefWindowProcW),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: instance,
                hIcon: null_mut(),
                hCursor: null_mut(),
                hbrBackground: GetStockObject(BLACK_BRUSH),
                lpszMenuName: null(),
                lpszClassName: class.as_ptr(),
            });
            let window = CreateWindowExW(
                WS_EX_NOPARENTNOTIFY,
                class.as_ptr(),
                null(),
                /* Without WS_CLIPSIBLINGS, and that is the whole trick. With it,
                Windows takes the part of this window that the page covers out
                of what it will show, which is all of it, whether or not the
                page draws anything there. */
                WS_CHILD,
                0,
                0,
                1,
                1,
                parent,
                null_mut(),
                instance,
                null(),
            );
            if window.is_null() {
                return Err("could not make a window for the picture".into());
            }
            Ok(Self {
                parent: parent as isize,
                window: window as isize,
                insets: Arc::default(),
            })
        }
    }

    /// Terso's own window.
    pub fn parent(&self) -> isize {
        self.parent
    }

    /// What libmpv is given to draw in.
    pub fn id(&self) -> String {
        self.window.to_string()
    }

    pub fn place(&self, insets: Insets) {
        *self.insets.lock().unwrap_or_else(|held| held.into_inner()) = insets;
        self.fit();
    }

    /// Put the picture where it belongs in the window as large as it is now,
    /// underneath everything else in it.
    pub fn fit(&self) {
        let insets = *self.insets.lock().unwrap_or_else(|held| held.into_inner());
        let (width, height) = size(self.parent);
        let Some((left, top, across, down)) = placed(insets, width, height) else {
            return;
        };
        // SAFETY: both windows live as long as the program.
        unsafe {
            SetWindowPos(
                self.window as HWND,
                HWND_BOTTOM,
                left,
                top,
                across,
                down,
                SWP_NOACTIVATE,
            );
        }
    }

    pub fn show(&self, shown: bool) {
        // SAFETY: the window lives as long as the program.
        unsafe { ShowWindow(self.window as HWND, if shown { SW_SHOWNA } else { SW_HIDE }) };
    }
}

fn size(window: isize) -> (i32, i32) {
    let mut rect = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    // SAFETY: writes one RECT.
    unsafe { GetClientRect(window as HWND, &mut rect) };
    (rect.right, rect.bottom)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_picture_follows_the_window() {
        let notes = Insets {
            left: 0,
            top: 60,
            right: 400,
            bottom: 90,
        };
        assert_eq!(
            placed(Insets::default(), 1280, 760),
            Some((0, 0, 1280, 760))
        );
        assert_eq!(placed(notes, 1280, 760), Some((0, 60, 880, 610)));
        assert_eq!(placed(notes, 1600, 900), Some((0, 60, 1200, 750)));
    }

    #[test]
    fn a_minimised_window_leaves_the_picture_alone() {
        assert_eq!(placed(Insets::default(), 0, 0), None);
        let wide = Insets {
            right: 400,
            ..Insets::default()
        };
        assert_eq!(placed(wide, 300, 200), None);
    }
}
