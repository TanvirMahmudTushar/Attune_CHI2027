"""Narration: text to a WAV file, and how long it lasts.

Piper runs on this server (ONNX, CPU), so the narration never leaves it. The voice model is
downloaded once into the cache. ``SilentSpeaker`` writes silence of a realistic length, for tests
and for servers without a voice.
"""

from __future__ import annotations

import json
import re
import threading
import wave
from pathlib import Path
from typing import Protocol

from attune.cpus import cpu_quota
from attune.logging import get_logger

log = get_logger("explainer.tts")

_SAY = [
    (re.compile(r"https?://\S+"), ""),
    (re.compile(r"\be\.g\.", re.I), "for example"),
    (re.compile(r"\bi\.e\.", re.I), "that is"),
    (re.compile(r"\bet al\.", re.I), "and colleagues"),
    (re.compile(r"\bvs\.?(?=\s)", re.I), "versus"),
    (re.compile(r"(\d)\s*%"), r"\1 percent"),
    (re.compile(r"(\d)\s*[×x](?=\W|$)"), r"\1 times"),
    (re.compile(r"\s*[≈~]\s*(?=\d)"), " about "),
    (re.compile(r"\s*±\s*"), " plus or minus "),
    (re.compile(r"\s*≤\s*"), " at most "),
    (re.compile(r"\s*≥\s*"), " at least "),
    (re.compile(r"\s*&\s*"), " and "),
    (re.compile(r"[*_#`]"), ""),
    (re.compile(r"\s+"), " "),
]


def speakable(text: str) -> str:
    """Narration as a voice should read it: no URLs or markdown, symbols spelled out."""
    for pattern, repl in _SAY:
        text = pattern.sub(repl, text)
    return text.strip()


class Speaker(Protocol):
    name: str

    def speak(self, text: str, out: Path) -> float:
        """Write ``text`` as speech to the WAV file ``out`` and return its length in seconds."""
        ...


def wav_seconds(path: Path) -> float:
    with wave.open(str(path), "rb") as w:
        return w.getnframes() / float(w.getframerate())


class SilentSpeaker:
    name = "silent"

    def __init__(self, words_per_minute: float = 155.0, rate: int = 22050) -> None:
        self.wpm = words_per_minute
        self.rate = rate

    def speak(self, text: str, out: Path) -> float:
        seconds = max(1.5, len(text.split()) / self.wpm * 60)
        frames = int(seconds * self.rate)
        with wave.open(str(out), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(self.rate)
            w.writeframes(b"\x00\x00" * frames)
        return frames / self.rate


class PiperSpeaker:
    name = "piper"

    def __init__(self, voice: str, voices_dir: Path, length_scale: float = 1.0) -> None:
        self.voice_name = voice
        self.voices_dir = voices_dir
        self.length_scale = length_scale
        self._voice = None
        self._lock = threading.Lock()

    def _load(self):
        if self._voice is None:
            from piper import PiperVoice
            from piper.download_voices import download_voice

            model = self.voices_dir / f"{self.voice_name}.onnx"
            if not model.exists() or not model.with_suffix(".onnx.json").exists():
                log.info("downloading Piper voice %s (one time)", self.voice_name)
                self.voices_dir.mkdir(parents=True, exist_ok=True)
                download_voice(self.voice_name, self.voices_dir)
            threads = cpu_quota()
            if threads is None:
                self._voice = PiperVoice.load(model)
            else:
                # PiperVoice.load leaves ONNX Runtime to size its threads by the host's cores, which
                # in a container with a CPU quota made the voice speak no faster than real time.
                import onnxruntime
                from piper.config import PiperConfig

                opts = onnxruntime.SessionOptions()
                opts.intra_op_num_threads, opts.inter_op_num_threads = threads, 1
                config = json.loads(model.with_suffix(".onnx.json").read_text(encoding="utf-8"))
                self._voice = PiperVoice(
                    config=PiperConfig.from_dict(config), download_dir=self.voices_dir,
                    session=onnxruntime.InferenceSession(str(model), sess_options=opts, providers=["CPUExecutionProvider"]),
                )
        return self._voice

    def speak(self, text: str, out: Path) -> float:
        from piper import SynthesisConfig

        with self._lock:  # one ONNX session, used by one job at a time
            voice = self._load()
            with wave.open(str(out), "wb") as w:
                voice.synthesize_wav(speakable(text), w, syn_config=SynthesisConfig(length_scale=self.length_scale))
        return wav_seconds(out)
