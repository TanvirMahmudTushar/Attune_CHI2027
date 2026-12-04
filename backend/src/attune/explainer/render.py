"""Animate one storyboard scene with ManimGL, in its own process.

A separate process per scene keeps OpenGL state, memory and crashes away from the API, lets a
stuck render be killed by timeout, and lets scenes render side by side.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from attune.explainer.checks import safe_latex
from attune.explainer.models import Scene

SCENE_FILE = Path(__file__).with_name("manim_scene.py")
ACCENTS = ("blue", "teal", "gold", "green", "blue", "teal", "gold", "green", "blue", "teal")


class RenderError(Exception):
    pass


@dataclass(frozen=True)
class RenderOptions:
    resolution: str = "1280x720"
    fps: int = 30
    background: str = "#0F1115"
    font: str = ""
    prefix: tuple[str, ...] = ()  # e.g. ("xvfb-run", "-a") on a headless Linux server
    timeout_s: float = 600.0
    ffmpeg: str = "ffmpeg"
    cache_dir: Path | None = None


def default_font() -> str:
    if sys.platform == "win32":
        return "Segoe UI"
    if sys.platform == "darwin":
        return "Helvetica Neue"
    return "DejaVu Sans"


def has_latex() -> bool:
    return shutil.which("latex") is not None


def _config(workdir: Path, opts: RenderOptions) -> Path:
    """A ManimGL config file for this job (ManimGL merges it over its own defaults)."""
    cache = (opts.cache_dir or workdir / "cache").as_posix()
    path = workdir / "manim.yml"
    path.write_text(
        "directories:\n"
        f"  cache: {json.dumps(cache)}\n"
        "file_writer:\n"
        f"  ffmpeg_bin: {json.dumps(opts.ffmpeg)}\n"
        "camera:\n"
        f"  background_color: {json.dumps(opts.background)}\n"
        # Not --fps: ManimGL 1.7 keeps that flag as a string and then divides by it.
        f"  fps: {int(opts.fps)}\n"
        # amsmath + amssymb cover every allow-listed command (see checks.py). ManimGL's default
        # template also loads dsfont, calligra, tipa and physics, which pull in 1 GB+ of TeX fonts.
        "tex:\n"
        "  template: basic\n"
        "text:\n"
        f"  font: {json.dumps(opts.font or default_font())}\n"
        "  alignment: CENTER\n"
        "log_level: WARNING\n",
        encoding="utf-8",
    )
    return path


def scene_spec(sc: Scene, *, index: int, total: int, title: str, lead: float, speech: float, length: float,
               font: str, plain: bool = False) -> dict:
    tex = (not plain and sc.kind == "equation" and safe_latex(sc.equation) and has_latex())
    return {
        "scene": sc.model_dump(), "index": index, "total": total, "title": title,
        "lead": lead, "speech": speech, "length": length, "font": font or default_font(),
        "accent": ACCENTS[index % len(ACCENTS)], "tex": tex,
    }


def render_scene(spec: dict, workdir: Path, name: str, opts: RenderOptions) -> Path:
    """Render ``spec`` to ``workdir/name.mp4`` and return that path. Blocking: call in a thread."""
    spec_path = workdir / f"{name}.json"
    spec_path.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    config = workdir / "manim.yml"
    if not config.exists():
        _config(workdir, opts)
    out = workdir / f"{name}.mp4"
    out.unlink(missing_ok=True)
    cmd = [
        *opts.prefix, sys.executable, "-m", "manimlib", str(SCENE_FILE), "ExplainerScene",
        "-w", "-r", opts.resolution, "-c", opts.background,
        "--video_dir", str(workdir), "--file_name", name, "--config_file", str(config),
    ]
    # openin_any/openout_any=p: TeX Live may only read and write files below the working folder.
    env = {**os.environ, "ATTUNE_SCENE_SPEC": str(spec_path), "PYTHONIOENCODING": "utf-8",
           "openin_any": "p", "openout_any": "p"}
    try:
        proc = subprocess.run(cmd, cwd=workdir, env=env, capture_output=True, text=True, encoding="utf-8",
                              errors="replace", timeout=opts.timeout_s, check=False)
    except subprocess.TimeoutExpired as exc:
        raise RenderError(f"scene {name} took longer than {opts.timeout_s:.0f}s") from exc
    except OSError as exc:
        raise RenderError(f"ManimGL could not start: {type(exc).__name__}") from exc
    if proc.returncode != 0 or not out.exists():
        lines = [ln for ln in (proc.stderr + proc.stdout).splitlines() if ln.strip()]
        error = next((ln.strip() for ln in reversed(lines) if "Error" in ln or "error" in ln), lines[-1] if lines else "")
        raise RenderError(f"scene {name} failed ({proc.returncode}): {error[:300]}")
    return out
