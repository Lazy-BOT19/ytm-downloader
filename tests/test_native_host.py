#!/usr/bin/env python3
"""Unit and end-to-end tests for the YTM Downloader native messaging host."""

from __future__ import annotations

import base64
import json
import os
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
NATIVE_DIR = ROOT_DIR / "native-host"
PLUGINS_DIR = NATIVE_DIR / "plugins" / "square_cover"
LAUNCHER = NATIVE_DIR / "launcher.sh"
XPI_PATH = ROOT_DIR / "dist" / "ytm-downloader.xpi"

sys.path.insert(0, str(NATIVE_DIR))
sys.path.insert(0, str(PLUGINS_DIR))
import host  # noqa: E402
from yt_dlp_plugins.postprocessor import square_cover  # noqa: E402


def get_embedded_cover_dimensions(filepath: str) -> tuple[int, int]:
    """Read (width, height) of the embedded cover image via ffprobe."""
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,disposition,width,height:stream_tags:format_tags",
            "-of",
            "json",
            filepath,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(res.stdout)

    # Check attached video stream (mp3/m4a/mp4/mkv/etc.)
    for stream in data.get("streams", []):
        if stream.get("codec_type") == "video" and stream.get("width") and stream.get("height"):
            return int(stream["width"]), int(stream["height"])

    # Check Vorbis/Opus METADATA_BLOCK_PICTURE tag
    tag_sources = [data.get("format", {}).get("tags", {})]
    for stream in data.get("streams", []):
        tag_sources.append(stream.get("tags", {}))

    for tags in tag_sources:
        for key, val in (tags or {}).items():
            if key.upper() == "METADATA_BLOCK_PICTURE" and val:
                raw = base64.b64decode(val)
                # FLAC picture block: type(4), mime_len(4), mime, desc_len(4), desc, width(4), height(4)
                pos = 4
                mime_len = struct.unpack(">I", raw[pos : pos + 4])[0]
                pos += 4 + mime_len
                desc_len = struct.unpack(">I", raw[pos : pos + 4])[0]
                pos += 4 + desc_len
                width, height = struct.unpack(">II", raw[pos : pos + 8])
                if width > 0 and height > 0:
                    return width, height
                # Some encoders leave width/height as 0 in the block header; probe raw image bytes.
                pos += 16  # skip w, h, depth, colors
                img_len = struct.unpack(">I", raw[pos : pos + 4])[0]
                img_bytes = raw[pos + 4 : pos + 4 + img_len]
                probe = subprocess.run(
                    [
                        "ffprobe",
                        "-v",
                        "error",
                        "-select_streams",
                        "v:0",
                        "-show_entries",
                        "stream=width,height",
                        "-of",
                        "json",
                        "-i",
                        "pipe:0",
                    ],
                    input=img_bytes,
                    capture_output=True,
                    check=True,
                )
                pdata = json.loads(probe.stdout.decode("utf-8"))
                st = pdata["streams"][0]
                return int(st["width"]), int(st["height"])

    raise AssertionError(f"No embedded cover found in {filepath}: {data}")


def write_frame(stream, payload: dict) -> None:
    encoded = json.dumps(payload).encode("utf-8")
    stream.write(struct.pack("@I", len(encoded)))
    stream.write(encoded)
    stream.flush()


def read_frame(stream) -> dict | None:
    raw_len = stream.read(4)
    if not raw_len or len(raw_len) < 4:
        return None
    msg_len = struct.unpack("@I", raw_len)[0]
    data = stream.read(msg_len)
    if len(data) < msg_len:
        return None
    return json.loads(data.decode("utf-8"))


class BuildCommandTests(unittest.TestCase):
    def test_audio_best_defaults(self) -> None:
        cmd = host.build_ytdlp_command("dQw4w9WgXcQ", None, "/tmp/out")
        self.assertIn("https://music.youtube.com/watch?v=dQw4w9WgXcQ", cmd)
        self.assertIn("--no-playlist", cmd)
        self.assertIn("--no-overwrites", cmd)
        self.assertIn("-x", cmd)
        self.assertIn("bestaudio/best", cmd)
        self.assertEqual(cmd[cmd.index("--audio-format") + 1], "best")
        self.assertIn("--embed-metadata", cmd)
        self.assertIn("--embed-thumbnail", cmd)
        self.assertIn("--plugin-dirs", cmd)
        self.assertEqual(cmd[cmd.index("--use-postprocessor") + 1], "SquareCover:when=video")
        self.assertNotIn("--audio-quality", cmd)

    def test_audio_mp3_quality(self) -> None:
        cmd = host.build_ytdlp_command(
            "dQw4w9WgXcQ",
            {"mode": "audio", "audioFormat": "mp3", "audioQuality": "320K", "embedMetadata": True, "skipDuplicates": False},
            "/tmp/out",
        )
        self.assertEqual(cmd[cmd.index("--audio-format") + 1], "mp3")
        self.assertEqual(cmd[cmd.index("--audio-quality") + 1], "320K")
        self.assertNotIn("--no-overwrites", cmd)
        self.assertIn("--embed-metadata", cmd)
        self.assertIn("--embed-thumbnail", cmd)
        self.assertEqual(cmd[cmd.index("--use-postprocessor") + 1], "SquareCover:when=video")

    def test_audio_no_metadata_disables_square_cover(self) -> None:
        cmd = host.build_ytdlp_command(
            "dQw4w9WgXcQ",
            {"mode": "audio", "audioFormat": "best", "embedMetadata": False},
            "/tmp/out",
        )
        self.assertNotIn("--embed-thumbnail", cmd)
        self.assertNotIn("--use-postprocessor", cmd)
        self.assertNotIn("--plugin-dirs", cmd)

    def test_audio_flac_and_wav(self) -> None:
        flac_cmd = host.build_ytdlp_command(
            "dQw4w9WgXcQ",
            {"mode": "audio", "audioFormat": "flac", "embedMetadata": True},
            "/tmp/out",
        )
        self.assertEqual(flac_cmd[flac_cmd.index("--audio-format") + 1], "flac")
        self.assertNotIn("--audio-quality", flac_cmd)
        self.assertIn("--embed-thumbnail", flac_cmd)
        self.assertEqual(flac_cmd[flac_cmd.index("--use-postprocessor") + 1], "SquareCover:when=video")

        wav_cmd = host.build_ytdlp_command(
            "dQw4w9WgXcQ",
            {"mode": "audio", "audioFormat": "wav", "embedMetadata": True},
            "/tmp/out",
        )
        self.assertEqual(wav_cmd[wav_cmd.index("--audio-format") + 1], "wav")
        self.assertIn("--embed-metadata", wav_cmd)
        self.assertNotIn("--embed-thumbnail", wav_cmd)
        self.assertNotIn("--use-postprocessor", wav_cmd)

    def test_video_mp4_1080(self) -> None:
        cmd = host.build_ytdlp_command(
            "dQw4w9WgXcQ",
            {"mode": "video", "videoFormat": "mp4", "videoQuality": "1080", "embedMetadata": True},
            "/tmp/out",
        )
        fmt = cmd[cmd.index("-f") + 1]
        self.assertIn("height<=1080", fmt)
        self.assertIn("ext=mp4", fmt)
        self.assertEqual(cmd[cmd.index("--merge-output-format") + 1], "mp4")
        self.assertNotIn("-x", cmd)
        self.assertIn("--embed-metadata", cmd)
        self.assertNotIn("--embed-thumbnail", cmd)


class SquareCoverTests(unittest.TestCase):
    def test_art_track_promotes_square_1200(self) -> None:
        info = {
            "thumbnails": [
                {
                    "id": "0",
                    "width": 226,
                    "height": 226,
                    "url": "https://yt3.googleusercontent.com/abc=w226-h226-l90-rj",
                },
                {
                    "id": "2",
                    "width": 544,
                    "height": 544,
                    "url": "https://yt3.googleusercontent.com/abc=w544-h544-l90-rj",
                },
                {
                    "id": "44",
                    "width": 1920,
                    "height": 1080,
                    "url": "https://i.ytimg.com/vi_webp/xf5d_N5_LYs/maxresdefault.webp",
                },
            ]
        }
        changed = square_cover.apply_square_cover(info)
        self.assertTrue(changed)
        best = info["thumbnails"][-1]
        self.assertEqual(best["width"], 1200)
        self.assertEqual(best["height"], 1200)
        self.assertIn("=w1200-h1200-l90-rj", best["url"])
        self.assertEqual(info["thumbnails"][-2]["width"], 544)
        self.assertEqual(info["thumbnail"], best["url"])

    def test_clip_thumbnails_left_untouched(self) -> None:
        original = [
            {"id": "29", "width": 320, "height": 180, "url": "https://i.ytimg.com/vi/abc/mqdefault.jpg"},
            {"id": "41", "width": 1920, "height": 1080, "url": "https://i.ytimg.com/vi_webp/abc/maxresdefault.webp"},
        ]
        info = {"thumbnails": list(original)}
        changed = square_cover.apply_square_cover(info)
        self.assertFalse(changed)
        self.assertEqual(info["thumbnails"], original)


class I18nTests(unittest.TestCase):
    def test_webextension_locales_parity(self) -> None:
        en = json.loads((ROOT_DIR / "extension" / "_locales" / "en" / "messages.json").read_text(encoding="utf-8"))
        fr = json.loads((ROOT_DIR / "extension" / "_locales" / "fr" / "messages.json").read_text(encoding="utf-8"))
        self.assertEqual(set(en.keys()), set(fr.keys()))
        for key in en:
            self.assertTrue(en[key].get("message"), f"Empty en message for {key}")
            self.assertTrue(fr[key].get("message"), f"Empty fr message for {key}")

    def test_shared_i18n_parity_and_resolution(self) -> None:
        script = f"""
const i18n = require({json.dumps(str(ROOT_DIR / "extension" / "i18n.js"))});
const enKeys = Object.keys(i18n.MESSAGES.en).sort();
const frKeys = Object.keys(i18n.MESSAGES.fr).sort();
if (JSON.stringify(enKeys) !== JSON.stringify(frKeys)) {{
  const onlyEn = enKeys.filter(k => !frKeys.includes(k));
  const onlyFr = frKeys.filter(k => !enKeys.includes(k));
  throw new Error(JSON.stringify({{ onlyEn, onlyFr }}));
}}
if (i18n.resolveLanguage('fr') !== 'fr') throw new Error('expected fr');
if (i18n.resolveLanguage('en') !== 'en') throw new Error('expected en');
if (i18n.t('statusDownloading', 'fr', {{ percent: 42 }}) !== 'Téléchargement… 42%') throw new Error('fr interp failed');
if (i18n.t('statusDownloading', 'en', {{ percent: 42 }}) !== 'Downloading… 42%') throw new Error('en interp failed');
console.log('i18n OK:', enKeys.length, 'keys');
"""
        res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=True)
        self.assertIn("i18n OK:", res.stdout)


class PackagingTests(unittest.TestCase):
    def test_xpi_structure(self) -> None:
        self.assertTrue(XPI_PATH.is_file(), f"Missing XPI: {XPI_PATH}")
        with zipfile.ZipFile(XPI_PATH, "r") as zf:
            names = set(zf.namelist())
        for required in (
            "manifest.json",
            "i18n.js",
            "_locales/en/messages.json",
            "_locales/fr/messages.json",
            "background.js",
            "content.js",
            "popup.html",
            "popup.css",
            "popup.js",
            "icons/icon.svg",
        ):
            self.assertIn(required, names)


class NativeHostE2ETests(unittest.TestCase):
    def test_ping(self) -> None:
        proc = subprocess.Popen(
            [str(LAUNCHER)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        assert proc.stdin and proc.stdout
        try:
            write_frame(proc.stdin, {"action": "ping"})
            resp = read_frame(proc.stdout)
            proc.stdin.close()
            self.assertIsNotNone(resp)
            assert resp is not None
            self.assertEqual(resp.get("type"), "pong")
            self.assertTrue(resp.get("ok"), f"ping failed: {resp}")
            self.assertTrue(resp.get("ffmpeg"), f"ffmpeg missing: {resp}")
            self.assertTrue(resp.get("ytdlp"), f"ytdlp missing: {resp}")
        finally:
            proc.wait(timeout=5)

    def test_live_download_audio_best(self) -> None:
        with tempfile.TemporaryDirectory(prefix="ytm_dl_test_") as tmp_dir:
            proc = subprocess.Popen(
                [str(LAUNCHER)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            assert proc.stdin and proc.stdout
            events: list[dict] = []
            try:
                write_frame(
                    proc.stdin,
                    {
                        "action": "download",
                        "id": "test_job_1",
                        "videoId": "jNQXAC9IVRw",
                        "title": "Me at the zoo",
                        "artist": "jawed",
                        "settings": {
                            "mode": "audio",
                            "audioFormat": "best",
                            "destination": tmp_dir,
                            "embedMetadata": True,
                            "skipDuplicates": True,
                        },
                    },
                )

                terminal = None
                while True:
                    msg = read_frame(proc.stdout)
                    if msg is None:
                        break
                    events.append(msg)
                    if msg.get("id") == "test_job_1" and msg.get("type") in ("done", "error", "cancelled"):
                        terminal = msg
                        break

                proc.stdin.close()
                self.assertIsNotNone(terminal, f"No terminal event. Events: {events}")
                assert terminal is not None
                self.assertEqual(terminal.get("type"), "done", f"Download failed: {terminal} (events={events})")

                progress_events = [e for e in events if e.get("type") == "progress"]
                self.assertGreaterEqual(len(progress_events), 1, f"Expected progress events, got: {events}")

                filepath = terminal.get("filepath", "")
                if not filepath or not os.path.isfile(filepath):
                    files = [p for p in Path(tmp_dir).iterdir() if p.is_file()]
                    self.assertTrue(files, f"No output file created in {tmp_dir}. terminal={terminal}")
                    filepath = str(files[0])
                self.assertGreater(os.path.getsize(filepath), 0)
                w, h = get_embedded_cover_dimensions(filepath)
                self.assertNotEqual(w, h, f"Expected non-square thumbnail for clip, got {w}x{h}")
            finally:
                try:
                    if proc.poll() is None:
                        proc.terminate()
                    proc.wait(timeout=10)
                except Exception:
                    proc.kill()

    def test_live_download_art_track_square_cover(self) -> None:
        with tempfile.TemporaryDirectory(prefix="ytm_dl_art_") as tmp_dir:
            proc = subprocess.Popen(
                [str(LAUNCHER)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
            )
            assert proc.stdin and proc.stdout
            events: list[dict] = []
            try:
                write_frame(
                    proc.stdin,
                    {
                        "action": "download",
                        "id": "test_art_1",
                        "videoId": "xf5d_N5_LYs",
                        "title": "I Love",
                        "artist": "Le chroniqueur sale",
                        "settings": {
                            "mode": "audio",
                            "audioFormat": "best",
                            "destination": tmp_dir,
                            "embedMetadata": True,
                            "skipDuplicates": True,
                        },
                    },
                )

                terminal = None
                while True:
                    msg = read_frame(proc.stdout)
                    if msg is None:
                        break
                    events.append(msg)
                    if msg.get("id") == "test_art_1" and msg.get("type") in ("done", "error", "cancelled"):
                        terminal = msg
                        break

                proc.stdin.close()
                self.assertIsNotNone(terminal, f"No terminal event. Events: {events}")
                assert terminal is not None
                self.assertEqual(terminal.get("type"), "done", f"Download failed: {terminal} (events={events})")

                filepath = terminal.get("filepath", "")
                if not filepath or not os.path.isfile(filepath):
                    files = [p for p in Path(tmp_dir).iterdir() if p.is_file()]
                    self.assertTrue(files, f"No output file created in {tmp_dir}. terminal={terminal}")
                    filepath = str(files[0])
                self.assertGreater(os.path.getsize(filepath), 0)

                w, h = get_embedded_cover_dimensions(filepath)
                self.assertEqual(w, h, f"Expected square cover for Art Track, got {w}x{h} ({filepath})")
                self.assertGreaterEqual(w, 500, f"Expected high-res square cover, got {w}x{h}")
            finally:
                try:
                    if proc.poll() is None:
                        proc.terminate()
                    proc.wait(timeout=10)
                except Exception:
                    proc.kill()


if __name__ == "__main__":
    unittest.main(verbosity=2)
