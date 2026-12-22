#!/usr/bin/env python3
"""Native Messaging Host for the YTM Downloader extension (Firefox/Gecko-based browsers)."""

from __future__ import annotations

import json
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,20}$")
ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")
ALREADY_DOWNLOADED_RE = re.compile(r"^\[download\]\s+(.*?)\s+has already been downloaded", re.IGNORECASE)
POSTPROCESS_MARKERS = (
    "[ExtractAudio]",
    "[Merger]",
    "[EmbedThumbnail]",
    "[Metadata]",
    "[Fixup",
    "[VideoConvertor]",
    "[ThumbnailsConvertor]",
)

ALLOWED_AUDIO_FORMATS = {"best", "mp3", "m4a", "opus", "flac", "wav"}
ALLOWED_VIDEO_FORMATS = {"mp4", "mkv", "webm"}
ALLOWED_VIDEO_QUALITIES = {"best", "1080", "720", "480"}
LOSSY_AUDIO_FORMATS = {"mp3", "m4a", "opus"}
PLUGINS_DIR = str(Path(__file__).resolve().parent / "plugins")

stdout_lock = threading.Lock()
state_lock = threading.Lock()
active_procs: dict[str, subprocess.Popen[str]] = {}
cancelled_ids: set[str] = set()
executor = ThreadPoolExecutor(max_workers=2)


def log_err(msg: str) -> None:
    try:
        sys.stderr.write(f"[ytm_downloader] {msg}\n")
        sys.stderr.flush()
    except Exception:
        pass


def send_message(payload: dict[str, Any]) -> None:
    encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    header = struct.pack("@I", len(encoded))
    with stdout_lock:
        sys.stdout.buffer.write(header)
        sys.stdout.buffer.write(encoded)
        sys.stdout.buffer.flush()


def read_message() -> dict[str, Any] | None:
    raw_len = sys.stdin.buffer.read(4)
    if not raw_len or len(raw_len) < 4:
        return None
    msg_len = struct.unpack("@I", raw_len)[0]
    if msg_len == 0:
        return None
    data = sys.stdin.buffer.read(msg_len)
    if len(data) < msg_len:
        return None
    return json.loads(data.decode("utf-8"))


def get_tool_version(binary: str, flag: str = "--version") -> str | None:
    path = shutil.which(binary)
    if not path:
        return None
    try:
        res = subprocess.run(
            [path, flag],
            capture_output=True,
            text=True,
            timeout=5,
        )
        out = (res.stdout or res.stderr or "").strip().splitlines()
        return out[0].strip() if out else "unknown"
    except Exception:
        return None


def resolve_destination(raw_dest: str | None) -> str:
    dest = (raw_dest or "").strip() or "~/Downloads"
    return os.path.abspath(os.path.expanduser(dest))


def parse_percent(raw: str) -> float:
    cleaned = ANSI_RE.sub("", raw or "").strip().rstrip("%").strip()
    try:
        val = float(cleaned)
        return max(0.0, min(100.0, round(val, 1)))
    except ValueError:
        return 0.0


def build_ytdlp_command(
    video_id: str,
    settings: dict[str, Any] | None,
    dest_dir: str,
) -> list[str]:
    cfg = settings or {}
    mode = cfg.get("mode", "audio")
    if mode not in ("audio", "video"):
        mode = "audio"

    skip_duplicates = bool(cfg.get("skipDuplicates", True))
    embed_metadata = bool(cfg.get("embedMetadata", True))

    url = f"https://music.youtube.com/watch?v={video_id}"
    cmd: list[str] = [
        "yt-dlp",
        "--newline",
        "--no-color",
        "--no-playlist",
        "--no-simulate",
        "--progress",
        "--progress-template",
        "download:YTM_PROG|%(progress.status)s|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s",
        "--print",
        "after_move:YTM_FILE|%(filepath)s",
        "-P",
        dest_dir,
        "-o",
        "%(artist,channel,uploader)s - %(title)s.%(ext)s",
    ]

    if skip_duplicates:
        cmd.append("--no-overwrites")

    if mode == "audio":
        audio_format = str(cfg.get("audioFormat", "best")).lower()
        if audio_format not in ALLOWED_AUDIO_FORMATS:
            audio_format = "best"

        cmd.extend(["-f", "bestaudio/best", "-x", "--audio-format", audio_format])

        if audio_format in LOSSY_AUDIO_FORMATS:
            quality = str(cfg.get("audioQuality", "0")).strip() or "0"
            cmd.extend(["--audio-quality", quality])

        if embed_metadata:
            cmd.append("--embed-metadata")
            if audio_format != "wav":
                cmd.extend(
                    [
                        "--plugin-dirs",
                        PLUGINS_DIR,
                        "--use-postprocessor",
                        "SquareCover:when=video",
                        "--embed-thumbnail",
                        "--convert-thumbnails",
                        "jpg",
                    ]
                )
    else:
        video_format = str(cfg.get("videoFormat", "mp4")).lower()
        if video_format not in ALLOWED_VIDEO_FORMATS:
            video_format = "mp4"

        video_quality = str(cfg.get("videoQuality", "best")).lower()
        if video_quality not in ALLOWED_VIDEO_QUALITIES:
            video_quality = "best"

        if video_quality == "best":
            if video_format == "mp4":
                selector = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best"
            else:
                selector = "bestvideo+bestaudio/best"
        else:
            if video_format == "mp4":
                selector = (
                    f"bestvideo[ext=mp4][height<={video_quality}]+bestaudio[ext=m4a]"
                    f"/bestvideo[height<={video_quality}]+bestaudio"
                    f"/best[height<={video_quality}]/best"
                )
            else:
                selector = (
                    f"bestvideo[height<={video_quality}]+bestaudio"
                    f"/best[height<={video_quality}]/best"
                )

        cmd.extend(["-f", selector, "--merge-output-format", video_format])
        if embed_metadata:
            cmd.append("--embed-metadata")

    cmd.append(url)
    return cmd


def handle_ping() -> None:
    ytdlp_ver = get_tool_version("yt-dlp", "--version")
    ffmpeg_ver = get_tool_version("ffmpeg", "-version")
    node_ver = get_tool_version("node", "--version")
    send_message(
        {
            "type": "pong",
            "ok": bool(ytdlp_ver),
            "ytdlp": ytdlp_ver,
            "ffmpeg": bool(ffmpeg_ver),
            "node": bool(node_ver),
            "defaultDestination": os.path.expanduser("~/Downloads"),
        }
    )


def _is_cancelled(job_id: str) -> bool:
    with state_lock:
        return job_id in cancelled_ids


def _clear_job(job_id: str) -> None:
    with state_lock:
        active_procs.pop(job_id, None)
        cancelled_ids.discard(job_id)


def _msg(lang: str, key: str, **kwargs: Any) -> str:
    is_fr = str(lang or "en").lower().startswith("fr")
    table = {
        "invalid_id": ("Identifiant vidéo invalide.", "Invalid video ID."),
        "ytdlp_missing": ("yt-dlp introuvable. Lance install.sh pour l'installer.", "yt-dlp not found. Run install.sh to install it."),
        "dest_error": ("Dossier de destination inaccessible : {exc}", "Destination folder is not accessible: {exc}"),
        "spawn_error": ("Impossible de lancer yt-dlp : {exc}", "Could not start yt-dlp: {exc}"),
        "dl_failed": ("Échec du téléchargement.", "Download failed."),
        "pick_prompt": ("Choisir le dossier de téléchargement", "Choose download folder"),
    }
    fr_tpl, en_tpl = table[key]
    tpl = fr_tpl if is_fr else en_tpl
    return tpl.format(**kwargs) if kwargs else tpl


def run_download(msg: dict[str, Any]) -> None:
    job_id = str(msg.get("id", "")).strip()
    video_id = str(msg.get("videoId", "")).strip()
    lang = str(msg.get("lang", "en")).strip()
    settings = msg.get("settings") if isinstance(msg.get("settings"), dict) else {}

    if not job_id:
        return

    if _is_cancelled(job_id):
        _clear_job(job_id)
        send_message({"type": "cancelled", "id": job_id})
        return

    if not VIDEO_ID_RE.match(video_id):
        send_message({"type": "error", "id": job_id, "error": _msg(lang, "invalid_id")})
        return

    if not shutil.which("yt-dlp"):
        send_message(
            {
                "type": "error",
                "id": job_id,
                "error": _msg(lang, "ytdlp_missing"),
            }
        )
        return

    try:
        dest_dir = resolve_destination(settings.get("destination"))
        os.makedirs(dest_dir, exist_ok=True)
    except OSError as exc:
        send_message(
            {
                "type": "error",
                "id": job_id,
                "error": _msg(lang, "dest_error", exc=exc),
            }
        )
        return

    cmd = build_ytdlp_command(video_id, settings, dest_dir)
    send_message({"type": "progress", "id": job_id, "status": "downloading", "percent": 0.0, "speed": "", "eta": ""})

    stderr_lines: list[str] = []
    final_filepath = ""
    skipped = False
    last_emit = 0.0
    last_percent = -1.0
    converting_sent = False

    try:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
    except Exception as exc:
        _clear_job(job_id)
        send_message({"type": "error", "id": job_id, "error": _msg(lang, "spawn_error", exc=exc)})
        return

    with state_lock:
        if job_id in cancelled_ids:
            proc.terminate()
            _clear_job(job_id)
            send_message({"type": "cancelled", "id": job_id})
            return
        active_procs[job_id] = proc

    def read_stderr() -> None:
        assert proc.stderr is not None
        for raw_line in proc.stderr:
            line = ANSI_RE.sub("", raw_line).strip()
            if line:
                stderr_lines.append(line)
                if len(stderr_lines) > 30:
                    stderr_lines.pop(0)

    stderr_thread = threading.Thread(target=read_stderr, daemon=True)
    stderr_thread.start()

    try:
        assert proc.stdout is not None
        for raw_line in proc.stdout:
            line = ANSI_RE.sub("", raw_line).strip()
            if not line:
                continue

            if line.startswith("YTM_PROG|"):
                parts = line.split("|", 4)
                if len(parts) >= 5:
                    _, p_status, p_pct, p_speed, p_eta = parts
                    pct = parse_percent(p_pct)
                    speed = "" if p_speed in ("NA", "Unknown", "") else p_speed.strip()
                    eta = "" if p_eta in ("NA", "Unknown", "") else p_eta.strip()
                    now = time.monotonic()
                    if p_status == "finished" or pct >= 100.0 or now - last_emit >= 0.18 or abs(pct - last_percent) >= 1.5:
                        last_emit = now
                        last_percent = pct
                        send_message(
                            {
                                "type": "progress",
                                "id": job_id,
                                "status": "downloading",
                                "percent": pct,
                                "speed": speed,
                                "eta": eta,
                            }
                        )
                continue

            if line.startswith("YTM_FILE|"):
                final_filepath = line[len("YTM_FILE|") :].strip()
                continue

            already_match = ALREADY_DOWNLOADED_RE.match(line)
            if already_match:
                skipped = True
                candidate = already_match.group(1).strip()
                if candidate:
                    final_filepath = candidate
                continue

            if not converting_sent and any(line.startswith(m) for m in POSTPROCESS_MARKERS):
                converting_sent = True
                send_message(
                    {
                        "type": "progress",
                        "id": job_id,
                        "status": "converting",
                        "percent": 99.0,
                        "speed": "",
                        "eta": "",
                    }
                )
    finally:
        returncode = proc.wait()
        stderr_thread.join(timeout=2)
        was_cancelled = _is_cancelled(job_id)
        _clear_job(job_id)

    if was_cancelled:
        send_message({"type": "cancelled", "id": job_id})
        return

    if returncode == 0:
        filename = os.path.basename(final_filepath) if final_filepath else ""
        send_message(
            {
                "type": "done",
                "id": job_id,
                "filepath": final_filepath,
                "filename": filename,
                "skipped": skipped,
            }
        )
    else:
        err_msg = _msg(lang, "dl_failed")
        for line in reversed(stderr_lines):
            if "ERROR:" in line:
                err_msg = line.split("ERROR:", 1)[1].strip() or line
                break
        else:
            if stderr_lines:
                err_msg = stderr_lines[-1]
        send_message({"type": "error", "id": job_id, "error": err_msg[:260]})


def handle_cancel(msg: dict[str, Any]) -> None:
    job_id = str(msg.get("id", "")).strip()
    if not job_id:
        return
    with state_lock:
        cancelled_ids.add(job_id)
        proc = active_procs.get(job_id)
    if proc is not None:
        try:
            proc.terminate()
        except Exception:
            pass


def handle_pick_folder(msg: dict[str, Any]) -> None:
    request_id = msg.get("requestId")
    lang = str(msg.get("lang", "en")).strip()
    prompt_text = _msg(lang, "pick_prompt").replace('"', '\\"')
    current_dest = resolve_destination(msg.get("currentDestination"))
    if os.path.isdir(current_dest):
        escaped = current_dest.replace("\\", "\\\\").replace('"', '\\"')
        script = (
            f'POSIX path of (choose folder with prompt "{prompt_text}" '
            f'default location (POSIX file "{escaped}"))'
        )
    else:
        script = f'POSIX path of (choose folder with prompt "{prompt_text}")'

    try:
        res = subprocess.run(
            ["osascript", "-e", script],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if res.returncode == 0 and res.stdout.strip():
            chosen = res.stdout.strip().rstrip("/") or "/"
            home = os.path.expanduser("~")
            if chosen == home:
                display = "~"
            elif chosen.startswith(home + "/"):
                display = "~/" + chosen[len(home) + 1 :]
            else:
                display = chosen
            send_message({"type": "folder_picked", "requestId": request_id, "path": display, "cancelled": False})
        else:
            send_message({"type": "folder_picked", "requestId": request_id, "cancelled": True})
    except Exception as exc:
        log_err(f"pick_folder failed: {exc}")
        send_message({"type": "folder_picked", "requestId": request_id, "cancelled": True, "error": str(exc)})


def handle_open_folder(msg: dict[str, Any]) -> None:
    target = resolve_destination(msg.get("path"))
    if not os.path.isdir(target):
        fallback = resolve_destination("~/Downloads")
        if os.path.isdir(fallback):
            target = fallback
        else:
            return
    subprocess.Popen(["open", target], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def handle_reveal_file(msg: dict[str, Any]) -> None:
    raw = str(msg.get("filepath") or "").strip()
    if not raw:
        return
    path = os.path.abspath(os.path.expanduser(raw))
    if os.path.exists(path):
        subprocess.Popen(["open", "-R", path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        parent = str(Path(path).parent)
        if os.path.isdir(parent):
            subprocess.Popen(["open", parent], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main() -> None:
    try:
        while True:
            msg = read_message()
            if msg is None:
                break
            action = msg.get("action")
            if action == "ping":
                handle_ping()
            elif action == "download":
                executor.submit(run_download, msg)
            elif action == "cancel":
                handle_cancel(msg)
            elif action == "pick_folder":
                threading.Thread(target=handle_pick_folder, args=(msg,), daemon=True).start()
            elif action == "open_folder":
                handle_open_folder(msg)
            elif action == "reveal_file":
                handle_reveal_file(msg)
    except Exception as exc:
        log_err(f"Fatal error: {exc}")
    finally:
        with state_lock:
            for proc in active_procs.values():
                try:
                    proc.terminate()
                except Exception:
                    pass
        executor.shutdown(wait=False, cancel_futures=True)


if __name__ == "__main__":
    main()
