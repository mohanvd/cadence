# Engine trial

Can libmpv draw the film underneath Cadence's page?

Today a film is played by the browser inside the window: FFmpeg cuts it into
pieces and a `<video>` element puts them back together. That is where the seeks
that land early, the converted codecs and the missing HDR come from. libmpv
does all of it itself, and draws straight to the graphics card.

This is a small program with one window, built the way Cadence's is: Tauri,
frameless, with a page on top. It answers one question and is then either moved
into the player, behind the `PlaybackEngine` interface, or deleted.

- `src/mpv.rs` talks to `libmpv-2.dll`, opened when the program starts.
- `src/host.rs` is the window the picture is drawn in, kept under the page.
- `src/check.rs` asks the questions and measures the answers.
- `ui/index.html` is the page, with controls in the new design.

`.github/workflows/engine-trial.yml` builds it on every push to `engine/mpv`,
makes two test films, runs the check on them and photographs the window.

    engine-trial.exe film.mkv                 open a film
    engine-trial.exe --check folder film.mkv  check it, leave the answers there, close
