"""Captions (WebVTT) and chapters from the narration and when each scene plays."""

from __future__ import annotations

import re
from dataclasses import dataclass

from attune.explainer.models import Chapter, Scene

MAX_CUE_CHARS = 90


@dataclass(frozen=True)
class Timing:
    """Where a scene sits in the finished video: it starts at ``start``, the voice begins ``lead``
    seconds later and speaks for ``speech`` seconds, and the scene lasts ``length`` in all."""

    start: float
    lead: float
    speech: float
    length: float


def _stamp(t: float) -> str:
    ms = round(max(0.0, t) * 1000)
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def cues(text: str) -> list[str]:
    """Caption-sized pieces: sentences, with long ones split at commas or between words."""
    out: list[str] = []
    for sentence in re.split(r"(?<=[.!?])\s+", " ".join(text.split())):
        parts = [sentence]
        if len(sentence) > MAX_CUE_CHARS:
            parts = [p.strip() for p in re.split(r"(?<=[,;:])\s+", sentence) if p.strip()]
        for p in parts:
            words, line = p.split(), ""
            for w in words:
                if line and len(line) + 1 + len(w) > MAX_CUE_CHARS:
                    out.append(line)
                    line = w
                else:
                    line = f"{line} {w}".strip()
            if line:
                out.append(line)
    return out


def webvtt(scenes: list[Scene], timings: list[Timing]) -> str:
    """Spreads each scene's caption cues over its speech, in proportion to their length."""
    lines = ["WEBVTT", ""]
    n = 1
    for sc, t in zip(scenes, timings, strict=True):
        pieces = cues(sc.narration)
        total = sum(len(p) for p in pieces) or 1
        at = t.start + t.lead
        for p in pieces:
            dur = t.speech * len(p) / total
            lines += [str(n), f"{_stamp(at)} --> {_stamp(at + dur)}", p.replace("-->", "→"), ""]
            at += dur
            n += 1
    return "\n".join(lines)


def chapters(scenes: list[Scene], timings: list[Timing]) -> list[Chapter]:
    return [
        Chapter(index=i, heading=sc.heading, start=round(t.start, 2), end=round(t.start + t.length, 2), narration=sc.narration)
        for i, (sc, t) in enumerate(zip(scenes, timings, strict=True))
    ]
