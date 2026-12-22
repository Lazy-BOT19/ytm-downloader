"""yt-dlp postprocessor plugin: prefer native square YouTube Music cover art.

For official YouTube Music Art Tracks, yt-dlp returns both the native square
album cover (googleusercontent.com `=w544-h544-...`) with low preference and a
16:9 letterboxed video thumbnail (`maxresdefault.webp`) with preference 0.
This plugin promotes the native square cover (upgraded to 1200x1200 when
served by googleusercontent.com) while leaving regular 16:9 music videos
untouched.
"""

from __future__ import annotations

import re
from typing import Any

try:
    from yt_dlp.postprocessor.common import PostProcessor
except ImportError:  # Allow importing helper logic outside yt-dlp's venv for tests.
    class PostProcessor:  # type: ignore[no-redef]
        def __init__(self, downloader: Any = None) -> None:
            self._downloader = downloader

        def to_screen(self, msg: str) -> None:
            pass

GUSER_SIZE_RE = re.compile(r"=w(\d+)-h(\d+)")


def _square_dimension(thumb: dict[str, Any]) -> int:
    """Return the side length if thumb is a native square cover, else 0."""
    w = thumb.get("width")
    h = thumb.get("height")
    if isinstance(w, int) and isinstance(h, int) and w > 0 and w == h:
        return w

    url = str(thumb.get("url") or "")
    if "googleusercontent.com" in url:
        match = GUSER_SIZE_RE.search(url)
        if match:
            uw, uh = int(match.group(1)), int(match.group(2))
            if uw > 0 and uw == uh:
                return uw
    return 0


def apply_square_cover(info: dict[str, Any]) -> bool:
    """Reorder info['thumbnails'] to prefer native square art when present.

    Returns True if thumbnails were modified, False otherwise.
    """
    thumbnails = info.get("thumbnails")
    if not isinstance(thumbnails, list) or not thumbnails:
        return False

    square_entries: list[tuple[int, int, dict[str, Any]]] = []
    other_entries: list[dict[str, Any]] = []

    for idx, thumb in enumerate(thumbnails):
        if not isinstance(thumb, dict):
            continue
        side = _square_dimension(thumb)
        if side > 0:
            square_entries.append((side, idx, thumb))
        else:
            other_entries.append(thumb)

    if not square_entries:
        return False

    # Pick the largest native square thumbnail.
    best_side, _idx, best_sq = max(square_entries, key=lambda item: (item[0], item[1]))
    new_list: list[dict[str, Any]] = list(other_entries)
    new_list.append(best_sq)

    best_url = str(best_sq.get("url") or "")
    if "googleusercontent.com" in best_url and GUSER_SIZE_RE.search(best_url) and best_side < 1200:
        hi_res = dict(best_sq)
        hi_res["id"] = f"{best_sq.get('id', 'square')}_1200"
        hi_res["url"] = GUSER_SIZE_RE.sub("=w1200-h1200", best_url, count=1)
        hi_res["width"] = 1200
        hi_res["height"] = 1200
        hi_res["ext"] = "jpg"
        new_list.append(hi_res)

    info["thumbnails"] = new_list
    info["thumbnail"] = new_list[-1].get("url")
    return True


class SquareCoverPP(PostProcessor):
    def run(self, info: dict[str, Any]) -> tuple[list[str], dict[str, Any]]:
        if apply_square_cover(info):
            thumb = info["thumbnails"][-1]
            self.to_screen(
                f"Using native square cover ({thumb.get('width')}x{thumb.get('height')})"
            )
        return [], info
