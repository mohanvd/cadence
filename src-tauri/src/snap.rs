//! Snap Layouts, for a maximise button Windows does not know is one.
//!
//! Windows 11 shows them over a caption button it drew. This window draws its
//! own, so the page says when the pointer has rested on it, and the shortcut
//! that opens the same layouts is pressed for it.

use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_LWIN, VK_Z,
};

/// Win down, Z down, Z up, Win up.
const WIN_Z: [(u16, u32); 4] = [
    (VK_LWIN, 0),
    (VK_Z, 0),
    (VK_Z, KEYEVENTF_KEYUP),
    (VK_LWIN, KEYEVENTF_KEYUP),
];

/// Offer the layouts for this window.
///
/// Win+Z goes to whichever window is in front, so nothing is pressed when that
/// is not this one: resting on the button of a window behind another would
/// otherwise rearrange the other.
#[tauri::command]
pub fn snap_layouts(window: tauri::Window) {
    if !window.is_focused().unwrap_or(false) {
        return;
    }
    let keys = WIN_Z.map(|(key, flags)| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: key,
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    });
    // Safety: the pointer and the count describe the array above, which
    // outlives the call, and the size is that of the struct it holds.
    unsafe {
        SendInput(
            keys.len() as u32,
            keys.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        );
    }
}
