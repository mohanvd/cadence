//! The words on the clipboard, for the menu a text field has.
//!
//! The page may put words there but not read them: WebView2 stops to ask, in a
//! bubble with a browser's name on it. Windows has no such question for a
//! program, so the program asks.

use windows_sys::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
use windows_sys::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};

/// `CF_UNICODETEXT`. Windows makes it from whatever kind of text was copied.
const WORDS: u32 = 13;

/// Nothing when there are no words there, or another program has it open.
#[tauri::command]
pub fn clipboard_text() -> Option<String> {
    // Safety: no window is named, which ties the clipboard to this thread, and
    // it is closed on this thread below.
    if unsafe { OpenClipboard(std::ptr::null_mut()) } == 0 {
        return None;
    }
    let words = read();
    // Safety: opened above.
    unsafe { CloseClipboard() };
    words
}

fn read() -> Option<String> {
    // Safety: the clipboard is open. The handle stays the clipboard's, so it is
    // locked and unlocked here and never freed, and nothing is read past the
    // size Windows gives for it.
    unsafe {
        let held = GetClipboardData(WORDS);
        if held.is_null() {
            return None;
        }
        let at = GlobalLock(held).cast::<u16>();
        if at.is_null() {
            return None;
        }
        let units = std::slice::from_raw_parts(at, GlobalSize(held) / 2);
        let words = until_nul(units);
        GlobalUnlock(held);
        Some(words)
    }
}

/// The block is often longer than what is in it, and ends at the first zero.
fn until_nul(units: &[u16]) -> String {
    let end = units.iter().position(|unit| *unit == 0);
    String::from_utf16_lossy(&units[..end.unwrap_or(units.len())])
}

#[cfg(test)]
mod tests {
    use super::until_nul;

    #[test]
    fn what_follows_the_end_is_not_read() {
        let block: Vec<u16> = "ترسو\0left over".encode_utf16().collect();
        assert_eq!(until_nul(&block), "ترسو");
    }

    #[test]
    fn a_block_with_no_end_is_read_to_its_edge() {
        let block: Vec<u16> = "Terso".encode_utf16().collect();
        assert_eq!(until_nul(&block), "Terso");
        assert_eq!(until_nul(&[]), "");
    }
}
