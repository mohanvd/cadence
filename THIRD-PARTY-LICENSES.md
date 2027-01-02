# Third-party licences

Terso itself is [proprietary](LICENSE). It is distributed with components
that are not, and those keep their own terms. Where they conflict with
Terso's licence, theirs prevail for their own code.

## FFmpeg

Terso reads files with FFmpeg. Its licence places obligations on how Terso is
built and shipped, so it is written out in full here.

| | |
|---|---|
| Licence | **LGPL-3.0-or-later** |
| Build | `ffmpeg-n8.1-latest-win64-lgpl-shared-8.1` from [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds) |
| Version | `n8.1.2-44-g7c533d0f86` |
| Source | <https://github.com/FFmpeg/FFmpeg/tree/release/8.1> |
| Shipped as | `ffmpeg.exe`, `ffprobe.exe` and seven `av*`/`sw*` DLLs in `resources/ffmpeg/` |

Version **3**, not 2.1: the build is configured `--enable-version3`, which
upgrades the LGPL to v3 so that components such as `libopencore-amr` can be
included. It is not configured `--enable-gpl` or `--enable-nonfree`, and
`libx264` and `libx265` are explicitly disabled. Nothing GPL is present, and
nothing may be added.

### What this requires, and how it is met

- **The library must stay replaceable.** The `shared` build is used, so the
  libraries are separate `.dll` files a user can substitute with their own. A
  static build would put Terso's own source under the LGPL's relinking terms.
  This is why `scripts/fetch-ffmpeg.mjs` pins the `shared` variant.
- **The library must not be modified.** It is downloaded from upstream and
  shipped byte-for-byte. Modifying it would mean publishing the modifications.
- **The licence text must accompany the binaries.** `FFmpeg-LICENSE.txt` is
  extracted from the upstream archive and installed alongside the DLLs.
  A public source tree satisfies this only by accident, and only for as long
  as it stays public, which is why the fetch script fails outright if the
  archive carries no licence file.
- **Reverse engineering for debugging modifications to FFmpeg must stay
  permitted.** Terso's licence carves this out of its own restrictions.
- **The corresponding source must be available.** The exact revision is named
  above.

### Before this goes to Android

**Do not carry this build to mobile.** LGPL-**3** on an app store is a known
problem: v3 carries the anti-circumvention and installation-information terms
that a store's distribution terms sit badly with, and on Android a user cannot
practically swap out a bundled `.so`, which is the freedom the LGPL is
protecting. Two ways out, both fine:

- Use the platform decoder. [Media3/ExoPlayer](https://developer.android.com/media/media3)
  is Apache-2.0 and has no such terms.
- Or build FFmpeg without `--enable-version3`, which keeps it at LGPL-2.1 and
  drops the components that forced the upgrade.

This is a decision to make before writing the mobile player, not after.

## libmpv

Films are played by libmpv, the library of the mpv player.

| | |
|---|---|
| Licence | **LGPL-3.0-or-later** |
| Build | `mpv-dev-lgpl-x86_64-20270101-git-d24e7fb002` from [zhongfly/mpv-winbuild](https://github.com/zhongfly/mpv-winbuild) |
| Version | `v0.42.0-325-gd24e7fb002`, with FFmpeg `N-131250-g70efb289e` inside |
| Source | [mpv](https://github.com/mpv-player/mpv/tree/d24e7fb002), [FFmpeg](https://github.com/FFmpeg/FFmpeg/tree/70efb289e), and the [build recipes](https://github.com/shinchiro/mpv-winbuild-cmake) for the rest |
| Shipped as | `libmpv-2.dll` in `resources/libmpv/` |

mpv is built with `-Dgpl=false` and its FFmpeg without `--enable-gpl`, which leaves
out x264, x265, Rubber Band and the DVD libraries. Nothing GPL is present, and
nothing may be added.

What the LGPL asks is met as it is for FFmpeg. It is a separate DLL, opened at run
time, and a user can put their own in its place. It is shipped byte for byte, which
`scripts/fetch-libmpv.mjs` checks by SHA-256. The notice, which also lists the
libraries linked into it, and the licence texts are in
[`src-tauri/notices/libmpv/`](src-tauri/notices/libmpv/libmpv-NOTICE.txt) and are
installed beside the DLL.

## JASSUB

The other LGPL component. When libmpv is not the one playing, ASS and SSA subtitles
are drawn by libass compiled to WebAssembly and shipped as
[`jassub`](https://github.com/ThaUnknown/jassub), pinned to `2.5.14`.

Its SPDX declaration is
`LGPL-2.1-or-later AND (FTL OR GPL-2.0-or-later) AND MIT AND MIT-Modern-Variant AND ISC AND NTP AND Zlib AND BSL-1.0`.
The dual term is FreeType, which Terso takes under the **FTL** rather than
the GPL. Nothing GPL is taken.

Version **2.1** here, not 3, so the mobile problem described above does not
apply to this one.

The requirement is the same shape as FFmpeg's and is met the same way: the
`.wasm` and worker files are emitted as separate assets and fetched at runtime
rather than inlined into the JavaScript bundle. That is what keeps them
replaceable. `SubtitleOverlay.tsx` imports them with Vite's `?url` suffix
precisely to force this. Inlining them, which a bundler will happily do to a
small asset, would turn a loaded library into a linked one.

## Bundled at runtime

| Component | Licence | Notes |
|-----------|---------|-------|
| [Tauri](https://tauri.app) | MIT / Apache-2.0 | The desktop shell. |
| [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | Microsoft proprietary | Ships with Windows; Terso does not redistribute it. |
| [libass](https://github.com/libass/libass) | ISC | Inside FFmpeg, libmpv and JASSUB. |
| [dav1d](https://code.videolan.org/videolan/dav1d), [libvpx](https://www.webmproject.org/code/), [libopus](https://opus-codec.org) | BSD-style | Inside FFmpeg. |
| [Material Symbols](https://github.com/google/material-design-icons) | Apache-2.0 | The rarer icons in the player, and every icon on the site: the Rounded style, copied as SVG paths into `brand/icons/glyphs.mjs`. |
| [Alexandria](https://fonts.google.com/specimen/Alexandria), [Inter](https://rsms.me/inter/) | OFL-1.1 | The faces titles are set in, and the stand-in for Segoe UI. |

## Built with

The Rust crates and npm packages Terso is compiled from are MIT or
Apache-2.0 except where their own manifests say otherwise. They are linked into
the executable and impose no obligation beyond attribution, which their
licences travel with in the dependency lockfiles.
