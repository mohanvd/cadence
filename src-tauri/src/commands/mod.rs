//! What the page may ask the shell to do.
//!
//! Thin on purpose: each one unwraps its arguments and hands them to the module
//! that knows the subject.

pub mod library;
pub mod media;
pub mod pick;
pub mod playlists;
