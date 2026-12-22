# YTM Downloader

A WebExtension for **Firefox** and Gecko-based browsers (Zen Browser, LibreWolf, Floorp, Waterfox) that downloads tracks directly from **YouTube Music** using `yt-dlp` and `ffmpeg`.

## Features

- Adds a download button in the YouTube Music player bar (next to Like) and on track rows in playlists, albums, and search results.
- Optional **auto-download on Like** toggle (skips unlikes and already-downloaded tracks).
- Configurable format and quality:
  - **Audio**: Best (auto), `MP3`, `M4A`, `OPUS`, `FLAC`, `WAV`
  - **Video**: `MP4`, `MKV`, `WebM` (`Best`, `1080p`, `720p`, `480p`)
- Automatic metadata and cover art embedding (prefers square `1200×1200` covers for official Art Tracks).
- Duplicate skipping and configurable output folder (`~/Downloads` by default, with native macOS folder picker).
- Compact progress widget above the player bar with cancel and Reveal in Finder actions.
- Bilingual UI (**English / French**) with `Auto` / `EN` / `FR` selector.

## Requirements

- macOS
- Firefox or a Gecko-based browser (Zen Browser, LibreWolf, Floorp, Waterfox)
- Homebrew, Python 3, `yt-dlp`, and `ffmpeg` (installed automatically by `./install.sh`)

## Installation

### 1. Install the Native Host

```bash
chmod +x install.sh
./install.sh
```

This installs missing Homebrew dependencies (`yt-dlp`, `ffmpeg`), registers the Native Messaging manifest for Firefox/Zen/LibreWolf, and builds `dist/ytm-downloader.xpi`.

### 2. Load the Extension

- **Temporary load**: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `extension/manifest.json`.
- **Unsigned local install** *(Developer Edition, Nightly, ESR, Zen, LibreWolf, Floorp)*: set `xpinstall.signatures.required` to `false` in `about:config`, then install `dist/ytm-downloader.xpi` from `about:addons`.

## Usage

1. Open [music.youtube.com](https://music.youtube.com).
2. Click the toolbar icon to check the **Ready** status and pick your format, output directory, and language.
3. Click the download button on the player bar or any track row.

## Tests

```bash
python3 tests/test_native_host.py
```

## License

[MIT](LICENSE)
