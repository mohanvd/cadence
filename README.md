<p align="center">
  <a href="https://terso.mohanadtarek.com">
    <img src="brand/social/readme-banner.png" alt="Terso. Everything plays. A keyboard-first media player for Windows." width="100%">
  </a>
</p>

<p align="center">
  <a href="https://github.com/mohanvd/terso/releases/latest"><img src="https://img.shields.io/github/v/release/mohanvd/terso?style=flat-square&label=release&labelColor=12110F&color=F97C3D" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-F3F1F0?style=flat-square&labelColor=12110F" alt="Windows 10 and 11">
  <a href="https://github.com/mohanvd/terso/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/mohanvd/terso/ci.yml?branch=main&style=flat-square&label=ci&labelColor=12110F" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-free%20to%20use-A6A4A3?style=flat-square&labelColor=12110F" alt="Licence: free to use, proprietary"></a>
</p>

<p align="center">
  <a href="https://terso.mohanadtarek.com/download"><b>Download for Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://terso.mohanadtarek.com">Website</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/mohanvd/terso/issues/new/choose">Report a problem</a>
</p>

<br>

**Terso** (ترسو) is a keyboard-first media player for Windows. It carries its own
decoder, so the MKV that stalls everywhere else plays here, and it keeps your
films, series, courses and music in the same quiet window.

No account, no administrator rights, no telemetry. Files are read from disk
and never leave it.

<p align="center">
  <img src="brand/screenshots/home.png" alt="Home in Terso: a film to go on with, the next episode and lesson beside it, and the library down the left." width="100%">
</p>

## Install

Download it from [terso.mohanadtarek.com](https://terso.mohanadtarek.com) and open it.
It asks nothing, needs no administrator rights, and starts Terso when it is done.

**Windows will warn you first.** The installer is not signed with a certificate
Windows knows, because those are paid for every year, so Windows cannot say who
made it. It says the same about any new program without one. To go on:

1. If the browser holds the download back, open its menu there and choose
   **Keep**.
2. At "Windows protected your PC", choose **More info**, then **Run anyway**.

Only do this for a copy from the address above or from this repository's
[releases](https://github.com/mohanvd/terso/releases). If Smart App Control is
on in Windows Security, it blocks the installer and offers no way past.

Terso updates itself: new releases are downloaded in the background and
applied the next time you restart it. Each one is checked against Terso's own key
before it is installed. To make it the player for a kind of file,
right-click one, choose **Open with** > **Choose another app**, pick
**Terso** and tick **Always**. Windows reserves that choice for you, so an
installer is not allowed to make it.

## What it does

**Opens on what you were in the middle of**

- Home puts the most recent unfinished thing first, with the next episode and the
  next lesson beside it. Under them are what was added this week and the albums
  played lately
- Add a folder and Terso works out what is in it. Films, series, courses and music
  have pages of their own, and episodes are told from films by their names, in
  Arabic too
- **Ctrl+K** searches everything from anywhere: films, episodes, songs, albums,
  lessons, playlists and commands. Spelling does not have to match, so اخر finds
  آخر. Paste a link into it to play the link
- **Ctrl+M** shrinks the window to the picture, or to the song and its sleeve, and
  keeps it above the others until you bring it back

**Plays what you throw at it**

- MP4, MKV, AVI, MOV, WMV, FLV, TS, M2TS, MPEG and more, with the codecs
  inside them: H.264, HEVC, AV1, AC-3, DTS
- The container is unwrapped and the picture handed to your graphics card
  untouched. Nothing is re-encoded unless a codec has to be, and then the
  encoder is the card's own. The title says which is happening
- Subtitles from inside the file: every track it carries, by name and
  language, whether plain text, styled ASS drawn by libass, or Blu-ray
  pictures. Or from a `.srt`, `.vtt`, `.ass` or `.ssa` beside the film, listed by
  language when it is named after it, with adjustable timing
- The next episode starts when one ends
- Resumes each file where you stopped, even after it is renamed or moved. Speed
  from 0.25× to 4×, frame-accurate stepping, timestamp bookmarks with notes, and
  the current frame saved as a PNG

**Follows a course**

- A lesson plays beside your notes and the rest of the course
- Type to add a note at that moment, without stopping the lesson. Choose a note to
  go back to it
- Speed is one click and each course keeps its own. Loop a part that needs hearing
  again

**Keeps your music**

- MP3, M4A, FLAC, WAV, Opus, Ogg, AAC, WMA and more. Lossless stays lossless:
  FLAC and Opus reach the decoder untouched, and the formats that cannot are
  converted to FLAC rather than to AAC
- Albums, artists, songs and playlists, read from the tags. An album says how it
  is stored, and a song's position is drawn as its own waveform
- Shuffle, repeat, and a queue beside the page that keeps what you added apart from
  the rest of the album
- Import an `.m3u` from a phone or another player and it finds the music by
  name and tag even when its paths point at a device you no longer have
- Playback carries on along the bottom while you look for the next record
- Fix what a file says it is, for one track or a whole record. It is written
  into the file, so every other player sees the correction, and nothing is
  re-encoded

**Stays out of the way**

- Every control is one key away, and the playback keys can be changed. Right-click
  almost anything for what you can do with it
- Settings for all of it in one place, Ctrl+comma from anywhere, with a search
  to find any one of them
- The Windows media keys and Now Playing panel, and Discord, if you switch it
  on
- Drag a file anywhere onto the window, open one from the dialog, or
  double-click it in Explorer

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| Ctrl + K | Search and commands |
| Ctrl + M | Mini player |
| Ctrl + O | Open a file |
| Ctrl + , | Settings |
| Space / K | Play / pause |
| ← / → | ±10 seconds |
| J / L | ±30 seconds |
| , / . | Previous / next frame |
| Home / End | Jump to start / end |
| N / P | Next / previous file |
| B | Add a bookmark |
| F | Fullscreen |
| C | Subtitles |
| S | Save frame as PNG |
| ? | Show all shortcuts |

## Layout

```
app/         the player: a React interface, built with Vite
site/        terso.mohanadtarek.com: an Astro page that ships no JavaScript
src-tauri/   the shell: a native window, written in Rust
brand/       the mark, the design tokens and the brand guide
```

The two front ends are separate projects with separate toolchains, and neither
one reads a file out of the other's directory. The site used to import the
player's stylesheet so that its picture of the window could not drift from the
window; it carries its own copy now. That import cost a Vercel project setting
to permit reading above the deployed root, and a build failure that said nothing
about why, which is a steep price for a landing page. The note at the top of
`site/src/styles/base.css` says what the copy owes the player and which files to
read it against when the two disagree.

## Building from source

Terso is a [Tauri](https://tauri.app) application: a React interface in a
native window, with the shell written in Rust.

You will need [Node.js](https://nodejs.org) 22 or newer, the
[Rust toolchain](https://rustup.rs), and the Visual Studio C++ build tools.
The build tools need the Windows SDK component, which the C++ workload
installs; without it the Rust linker has no `kernel32.lib` to link against.

```bash
npm install
npm run fetch:ffmpeg  # once, before the first desktop build
npm run fetch:libmpv  # and this
npm run app:dev       # run the player
npm run app:build     # produce an installer
npm run site:dev      # run the website
```

`npm run dev` serves the interface on its own in a browser, which is a faster
loop for work that does not touch the desktop shell. Playback there is limited
to what the browser opens by itself, because the pipeline below lives in the
shell.

Seven things are worth knowing, because none of them has anywhere to say so:

- Terso plays what it plays because FFmpeg is bundled with it. The binaries
  are not in the repository: they are 138MB of somebody else's build output and
  go stale the moment upstream fixes a decoder, so `npm run fetch:ffmpeg`
  downloads a pinned LGPL build into `src-tauri/ffmpeg/`. The bundler treats
  that directory as a resource, and a build without it produces an installer
  that runs and cannot open a Matroska file.

- Films on the computer are played by libmpv, in a window under the page, which is
  see-through while one shows. `npm run fetch:libmpv` downloads one LGPL build of
  it, by name and SHA-256, into `src-tauri/libmpv/`. Music, links and anything
  libmpv cannot open play through the page's own `<video>`, as does everything
  when the DLL is missing. The page sends the shell typed orders and never a name
  or an option of libmpv's.

- In that `<video>`, subtitle scripts, ASS and SSA, are drawn by libass, compiled to
  WebAssembly and shipped as `jassub`. It is the library mpv and VLC draw them
  with, and it is here for the same reason FFmpeg is: the format has no
  specification worth the name, so a second implementation would only be a
  second set of answers. Like FFmpeg it is LGPL, and like FFmpeg it is pinned
  to an exact version, because the player names files inside the package,
  which is not something a minor release promises to keep still.

- `version` in `src-tauri/tauri.conf.json` is a path to `package.json` rather
  than a number. That file is the only place a version is written, so the
  installer, the update manifest and what the app reports cannot drift apart.
- `src-tauri/installer/installer.nsi` is Tauri's own NSIS template, pinned to
  the CLI version, with four changes: the wizard is skipped, the player is
  started afterwards, file types are registered under class names of its own with
  an "Open with" entry rather than through Tauri's `APP_ASSOCIATE`, and the folder
  and registry keys keep the name Cadence, so that it upgrades in place.
  Each is commented in place. It has to be re-pinned when the CLI is upgraded.
- The updater runs that same installer with `/P /R /UPDATE`. Anything done to
  the template has to leave those working. The `Installer` workflow proves the
  registry half of that on every change to the template: it builds the
  installer, upgrades the last release to it, uninstalls, and checks what each
  step left behind (`scripts/test-installer.ps1`). Whether the updater itself
  then finds and applies the release can still only be proved by two real
  releases.
- The icons, favicons, installer bitmaps, link previews and the design tokens
  in `app/` and `site/` are all generated from `brand/` by `npm run brand`.
  Edit the master there, run the script, and commit what it wrote. See
  [brand/README.md](brand/README.md).

## Releasing

Releases are cut from tags. Pushing a `v*` tag builds the installer, signs it,
and opens a draft release with the update manifest attached; publishing that
draft is what delivers the update to everyone already running Terso.

`package.json` is the only place a version number is written: the installer and
the version the interface reports are both read from it.

```bash
npm version minor          # commits the bump and tags it
git push --follow-tags
```

### Where the files go

The release is created in this repository, on the tag that was pushed, and the
installers are attached to it.

Nothing outside points at GitHub directly, though. Both public addresses go
through the site:

| Address | Redirects to | Who asks for it |
|---|---|---|
| `terso.mohanadtarek.com/download` | `Terso-Setup.exe` on the latest release | the download button |
| `terso.mohanadtarek.com/latest.json` | the update manifest on the latest release | the updater |

The player was called Cadence up to 0.10.2. The folder it is installed in and
everything it saves keep that name, so that an update finds what is already
there. See [brand/README.md](brand/README.md).

Both also answer at `cadence.auva.dev`, where the site used to live, and always
have to: every copy up to 0.10.2 asks for its updates there and nowhere else.
Later ones ask `terso.mohanadtarek.com` and then this repository's latest release.
Everything else there, and at `cadence.mohanadtarek.com`, redirects to the new
address.

They are ordinary redirects in `site/vercel.json`. This indirection is not
decoration. `latest.json`'s address is compiled into every binary ever shipped
and can never be changed retroactively, so it has to name something we will own
for as long as Terso exists. The files have moved twice already, out of this
repository and back into it, and the second move was one line of `vercel.json`
because of this; it must never again be a new build.

The workflow uploads the installer twice: under the bundler's own name,
`Terso_<version>_x64-setup.exe`, which is what the update manifest points at, and
as `Terso-Setup.exe`, which is what the redirect above resolves to. The fixed
name exists because a link cannot name a filename that changes every release.

### Secrets

One, on this repository, and a second if the key has a password:

| Secret | Without it |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | the installer is unsigned and the updater rejects it |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | a key that has a password cannot be opened |

Creating the release needs no secret: the workflow's own token does it.

## Brand

The mark, the palette, the type and the voice are written down in
[brand/README.md](brand/README.md), with every logo file and the design
tokens beside it.

## Licence

Terso is proprietary. The source is here to be read, and the licence is not
an open-source one: see [LICENSE](LICENSE) for what it does and does not grant.

It is built on components that are not, and two of them, FFmpeg and JASSUB,
are LGPL and place real conditions on how it is shipped. Those conditions are
written out in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md), including
one that has to be settled before the Android player is written.
