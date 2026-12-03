"""ffmpeg: put each scene's picture and voice together, then join the scenes into one MP4."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path


class MediaError(Exception):
    pass


def _run(cmd: list[str], timeout: float = 300) -> str:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False,
                              encoding="utf-8", errors="replace")
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise MediaError(f"{Path(cmd[0]).name} could not run: {type(exc).__name__}") from exc
    if proc.returncode != 0:
        tail = proc.stderr.strip().splitlines()[-3:]
        raise MediaError(f"{Path(cmd[0]).name} failed ({proc.returncode}): {' | '.join(tail)}")
    return proc.stdout


def probe_seconds(path: Path, ffprobe: str = "ffprobe") -> float:
    out = _run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)], timeout=60)
    return float(json.loads(out)["format"]["duration"])


def mux_scene(video: Path, audio: Path, out: Path, *, lead: float, length: float, ffmpeg: str = "ffmpeg") -> None:
    """The scene's video with its narration starting ``lead`` seconds in, padded with silence to
    exactly ``length`` seconds so every scene joins cleanly."""
    delay = int(lead * 1000)
    _run([
        ffmpeg, "-y", "-loglevel", "error", "-i", str(video), "-i", str(audio),
        "-filter_complex", f"[1:a]aresample=48000,adelay={delay}:all=1,apad[a]",
        "-map", "0:v:0", "-map", "[a]", "-t", f"{length:.3f}",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-ar", "48000",
        str(out),
    ])


def concat(segments: list[Path], out: Path, *, ffmpeg: str = "ffmpeg") -> None:
    """Join scene segments (same codecs and size) without re-encoding; fast start for streaming."""
    listing = out.with_suffix(".txt")
    # The concat demuxer's quoting: a ' inside a quoted path is written as '\''.
    quoted = (p.resolve().as_posix().replace("'", "'\\''") for p in segments)
    listing.write_text("".join(f"file '{q}'\n" for q in quoted), encoding="utf-8")
    try:
        _run([ffmpeg, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(listing),
              "-c", "copy", "-movflags", "+faststart", str(out)])
    finally:
        listing.unlink(missing_ok=True)
