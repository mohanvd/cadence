//! The window the picture is drawn in.
//!
//! Cadence's window holds two things, one over the other: this, at the bottom,
//! which belongs to libmpv, and the web page above it, which is see-through
//! wherever it draws nothing. Windows puts the two together, on the graphics
//! card, so the page never touches a frame of the film.

use std::ptr::{null, null_mut};

use windows_sys::Win32::Foundation::{HWND, POINT, RECT};
use windows_sys::Win32::Graphics::Gdi::{
    ClientToScreen, GetDC, GetPixel, GetStockObject, ReleaseDC, BLACK_BRUSH,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, GetClientRect, RegisterClassW, SetWindowPos, HWND_BOTTOM,
    SWP_NOACTIVATE, SWP_SHOWWINDOW, WNDCLASSW, WS_CHILD, WS_EX_NOPARENTNOTIFY, WS_VISIBLE,
};

/// A window handle, kept as a number so it can cross threads.
#[derive(Clone, Copy)]
pub struct Host {
    parent: isize,
    window: isize,
}

impl Host {
    /// Made on the thread that owns the parent, which is the one with a message loop.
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
                WS_CHILD | WS_VISIBLE,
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
            let host = Self {
                parent: parent as isize,
                window: window as isize,
            };
            host.fill();
            Ok(host)
        }
    }

    /// No window of our own: libmpv makes its own, straight inside the parent.
    pub fn none(parent: HWND) -> Self {
        Self {
            parent: parent as isize,
            window: parent as isize,
        }
    }

    /// What libmpv is given to draw in.
    pub fn id(&self) -> String {
        self.window.to_string()
    }

    /// Cover the whole of the parent, underneath everything else in it.
    pub fn fill(&self) {
        if self.window == self.parent {
            return;
        }
        let (width, height) = size(self.parent);
        // SAFETY: both windows live as long as the program.
        unsafe {
            SetWindowPos(
                self.window as HWND,
                HWND_BOTTOM,
                0,
                0,
                width,
                height,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    /// Whether the picture's window is exactly as large as the one around it.
    pub fn fits(&self) -> bool {
        size(self.parent) == size(self.window)
    }

    /// The colours in the middle of the window, as they are on the screen, after
    /// Windows has put everything together. The only honest answer to whether
    /// the film can be seen.
    pub fn seen(&self) -> Vec<[i32; 3]> {
        let (width, height) = size(self.parent);
        // SAFETY: reads the screen, and gives back what it was read through.
        unsafe {
            let screen = GetDC(null_mut());
            let mut colours = Vec::new();
            for across in 1..=6 {
                for down in 1..=5 {
                    let mut point = POINT {
                        x: width * (20 + across * 5) / 100,
                        y: height * (25 + down * 7) / 100,
                    };
                    ClientToScreen(self.parent as HWND, &mut point);
                    let colour = GetPixel(screen, point.x, point.y);
                    colours.push([
                        (colour & 0xFF) as i32,
                        (colour >> 8 & 0xFF) as i32,
                        (colour >> 16 & 0xFF) as i32,
                    ]);
                }
            }
            ReleaseDC(null_mut(), screen);
            colours
        }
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
