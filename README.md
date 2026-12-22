<div align="center">
  <img src="extension/icons/icon.svg" width="72" height="72" alt="YTM Downloader icon" />
  <h1>YTM Downloader</h1>
  <p>Firefox and Zen Browser extension to download YouTube Music tracks with yt-dlp and ffmpeg.</p>
  <p>
    <img src="https://img.shields.io/badge/JavaScript-f7df1e?style=flat-square&logo=javascript&logoColor=black&labelColor=0d1117" alt="JavaScript" />
    <img src="https://img.shields.io/badge/macOS-Gecko-21262d?style=flat-square&labelColor=0d1117" alt="macOS and Gecko" />
    <img src="https://img.shields.io/badge/i18n-EN%20%2F%20FR-21262d?style=flat-square&labelColor=0d1117" alt="English and French" />
    <img src="https://img.shields.io/badge/License-MIT-21262d?style=flat-square&labelColor=0d1117" alt="MIT License" />
  </p>
  <p>
    <a href="#features">Features</a> ·
    <a href="#formats">Formats</a> ·
    <a href="#installation">Installation</a> ·
    <a href="#usage">Usage</a> ·
    <a href="#license">License</a>
  </p>
</div>

<p align="center">
  <img src="docs/preview.png" alt="YTM Downloader extension popup" width="330" />
</p>

Adds a download button directly inside the YouTube Music player bar and on track rows in playlists, albums, and search results, powered by a local Python native host wrapping `yt-dlp` and `ffmpeg`.

## Features

- Inline download button in the YouTube Music player bar (next to Like) and on individual track rows.
- Optional **auto-download on Like** toggle (skips unlikes and already-downloaded tracks).
- Compact progress widget above the player bar with cancel and **Reveal in Finder** actions.
- Duplicate detection and configurable output folder (`~/Downloads` by default).
- Bilingual interface (**English / French**) with `Auto` / `EN` / `FR` selector.

## Formats

| Mode | Formats | Quality Options |
| --- | --- | --- |
| **Audio only** | Best (auto), `MP3`, `M4A`, `OPUS`, `FLAC`, `WAV` | Source / bitrate selector |
| **Video + Audio** | `MP4`, `MKV`, `WebM` | `Best`, `1080p`, `720p`, `480p` |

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

Installs missing Homebrew dependencies (`yt-dlp`, `ffmpeg`), registers the Native Messaging manifest for Firefox / Zen / LibreWolf, and builds `dist/ytm-downloader.xpi`.

### 2. Load the Extension

- **Temporary load**: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `extension/manifest.json`.
- **Unsigned local install** *(Developer Edition, Nightly, ESR, Zen, LibreWolf, Floorp)*: set `xpinstall.signatures.required` to `false` in `about:config`, then install `dist/ytm-downloader.xpi` from `about:addons`.

## Usage

1. Open [music.youtube.com](https://music.youtube.com).
2. Click the toolbar icon to confirm **Host ready**, select format/quality, output folder, and language.
3. Click the download button on the player bar or any track row.

## Tests

```bash
python3 tests/test_native_host.py
```

## License

[MIT](LICENSE)
