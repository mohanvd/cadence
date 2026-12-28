use std::path::{Path, PathBuf};
use std::{env, fs, io};

fn main() {
    tauri_build::build();
    println!("cargo:rerun-if-changed=ffmpeg");
    if let Err(err) = place_ffmpeg() {
        println!("cargo:warning=FFmpeg was not placed beside the program: {err}");
    }
}

/// Put FFmpeg beside the program, where a build that is not installed looks for it.
///
/// `tauri_build` means to, but version 2.6 finds that folder by going up a
/// fixed number of levels, and cargo 1.100 nests its build folders one deeper.
/// The files then land in `build/ffmpeg` and nothing that needs FFmpeg plays.
/// The installer is not affected. Remove this once Tauri is updated.
fn place_ffmpeg() -> io::Result<()> {
    let from = Path::new("ffmpeg");
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap_or_default());
    let build = out.ancestors().find(|dir| dir.ends_with("build"));
    let (true, Some(profile)) = (from.is_dir(), build.and_then(Path::parent)) else {
        return Ok(());
    };
    let to = profile.join("ffmpeg");
    fs::create_dir_all(&to)?;
    for file in fs::read_dir(from)? {
        let file = file?;
        let there = to.join(file.file_name());
        // A file already in place may be in use by a running copy of the app.
        if fs::metadata(&there).map(|old| old.len()).ok() != Some(file.metadata()?.len()) {
            fs::copy(file.path(), there)?;
        }
    }
    Ok(())
}
