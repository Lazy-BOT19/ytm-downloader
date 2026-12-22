# YTM Downloader

A WebExtension for **Firefox and Gecko-based browsers** (Firefox, Zen Browser, LibreWolf, Floorp, Waterfox, etc.) that downloads tracks directly from **YouTube Music** via `yt-dlp` and `ffmpeg`.

## Features

- **Integrated Download buttons**: adds a download button directly inside the YouTube Music player bar (next to the Like button) plus a subtle hover button on every track row in playlists, albums, and search results.
- **Auto-download on Like**: optional toggle in the popup to automatically download every newly liked track (ignores unlikes and already-downloaded tracks).
- **Configurable format & quality**:
  - Mode: **Audio only** (default) or **Video + Audio**.
  - Audio formats: **Best quality (auto)** (default), `MP3`, `M4A (AAC)`, `OPUS`, `FLAC (Lossless)`, `WAV`.
  - Video formats: `MP4` (default), `MKV`, `WebM` with quality options (`Best`, `1080p`, `720p`, `480p`).
  - Automatic metadata & cover art embedding (enabled by default).
  - Skip duplicates if the file already exists (enabled by default).
  - Customizable destination folder (**`~/Downloads`** by default) with a native macOS folder picker.
- **Smart cover art handling**: automatically prefers native square HD cover art (`1200×1200`) for official YouTube Music *Art Tracks* while leaving regular 16:9 music video thumbnails untouched.
- **Discreet status indicator**: compact floating widget above the player bar (progress ring, speed/percentage, expandable drawer with Cancel / Reveal in Finder) that automatically hides once downloads finish.
- **Bilingual UI (English / French)**: automatically follows the browser UI language (`fr*` → French, otherwise English) and provides a manual `Auto` / `EN` / `FR` selector in the popup.

## Requirements

- macOS
- A Firefox / Gecko-based browser (e.g., Firefox, Zen Browser, LibreWolf, Floorp, Waterfox)
- Homebrew
- Python 3
- `yt-dlp` and `ffmpeg` (checked and installed automatically by `./install.sh`)

## Installation

### 1. Install the Native Messaging Host

```bash
chmod +x install.sh
./install.sh
```

The installer:
- checks and installs `yt-dlp` and `ffmpeg` via Homebrew if missing;
- installs the Native Messaging manifest in `~/Library/Application Support/Mozilla/NativeMessagingHosts/` (and dedicated folders for Zen Browser / LibreWolf when present);
- builds `dist/ytm-downloader.xpi`;
- verifies connectivity with the native host and stops any stale `host.py` process.

### 2. Load the extension in your browser

**Temporary (quick test)**:
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**
3. Select `extension/manifest.json`.

**Permanent (unsigned local install)**:
1. Open `about:config` and set `xpinstall.signatures.required` to `false` *(supported on Developer Edition, Nightly, ESR, Zen Browser, LibreWolf, Floorp, etc.)*.
2. Drag and drop `dist/ytm-downloader.xpi` into the browser window (or open `about:addons` → gear icon → **Install Add-on From File…**).

## Usage

1. Open [music.youtube.com](https://music.youtube.com).
2. Click the **YTM Downloader** toolbar icon to confirm the green **Ready** badge and configure your preferences (language, format, destination, auto-download on like).
3. Use the download button next to the Like button or hover any track row — the discreet widget in the bottom-right corner tracks progress.

## Tests

```bash
python3 tests/test_native_host.py
```

## License

Released under the [MIT License](./LICENSE).
