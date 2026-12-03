"""Explainer jobs: accept an upload, run the agent in the background, report progress, clean up.

Privacy: the PDF is deleted as soon as its text is read; the video, captions and job record are
deleted ``explainer_ttl_minutes`` after the job finishes (or at once, on request). Job ids are
long random tokens, the only way to reach a job's files. Nothing about the paper is logged.
Each client may start ``explainer_per_hour`` jobs an hour, counted against a salted hash of its IP
that is never stored or logged, the same way as the API's rate limit.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import importlib.util
import re
import secrets
import shutil
import time
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from attune.config import Settings
from attune.explainer.models import ExplainResult
from attune.explainer.pdf import PaperError
from attune.logging import get_logger

log = get_logger("explainer.jobs")

JobState = Literal["queued", "running", "done", "failed"]
JOB_ID = re.compile(r"^[A-Za-z0-9_-]{20,64}$")

STAGES: list[tuple[str, str]] = [
    ("read", "Reading the paper"),
    ("digest", "Finding the key ideas"),
    ("direct", "Writing the storyboard"),
    ("check", "Checking it against the paper"),
    ("narrate", "Recording the narration"),
    ("render", "Animating the scenes"),
    ("assemble", "Putting the video together"),
]
REQUIRED_MODULES = ("langgraph", "langchain_groq", "langchain_core", "manimlib", "pypdf")


class Busy(Exception):
    """The queue is full or this client has used its hourly allowance. ``retry_after`` in seconds."""

    def __init__(self, message: str, retry_after: int) -> None:
        super().__init__(message)
        self.retry_after = retry_after


@dataclass
class Job:
    id: str
    dir: Path
    state: JobState = "queued"
    stage: str = "read"
    progress: float = 0.0
    message: str = "Waiting for a free slot"
    error: str | None = None
    result: ExplainResult | None = None
    created: float = field(default_factory=time.time)
    finished: float | None = None

    @property
    def video(self) -> Path:
        return self.dir / "explainer.mp4"

    @property
    def captions(self) -> Path:
        return self.dir / "captions.vtt"


def friendly_error(exc: BaseException) -> str:
    """A message the person can act on. Never includes upstream text or anything from the paper."""
    if isinstance(exc, PaperError):
        return str(exc)
    name = type(exc).__name__
    status = getattr(exc, "status_code", None)
    if name == "AuthenticationError" or status in (401, 403):
        return "The explainer is not set up correctly on this server (the model key was refused)."
    if name == "RateLimitError" or status == 429:
        return "The language model is busy right now. Please try again in a few minutes."
    if name in ("APIConnectionError", "APITimeoutError", "TimeoutError"):
        return "The language model could not be reached. Please try again in a moment."
    if name in ("RenderError", "MediaError"):
        return "The animation could not be made for this paper. Please try again."
    return "Something went wrong while making the video. Please try again."


class _Quota:
    """Starts per client per hour, keyed by an HMAC of the IP with a salt that rotates daily."""

    def __init__(self, per_hour: int) -> None:
        self.per_hour = per_hour
        self._salt, self._born = secrets.token_bytes(32), time.monotonic()
        self._hits: dict[str, deque[float]] = {}

    def take(self, ip: str) -> int:
        """0 if allowed (and counted), else seconds until the next start is allowed."""
        if self.per_hour <= 0:
            return 0
        now = time.monotonic()
        if now - self._born > 86_400:
            self._salt, self._born, self._hits = secrets.token_bytes(32), now, {}
        key = hmac.new(self._salt, ip.encode(), hashlib.sha256).hexdigest()[:16]
        self._hits = {k: v for k, v in self._hits.items() if v and now - v[-1] < 3600}
        window = self._hits.setdefault(key, deque())
        while window and now - window[0] > 3600:
            window.popleft()
        if len(window) >= self.per_hour:
            return max(1, int(3600 - (now - window[0])))
        window.append(now)
        return 0


class ExplainerService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.root = settings.cache_dir / "explainer" / "jobs"
        self.jobs: dict[str, Job] = {}
        self._tasks: set[asyncio.Task] = set()
        self._slots = asyncio.Semaphore(max(1, settings.explainer_concurrency))
        self._quota = _Quota(settings.explainer_per_hour)
        self._sweeper: asyncio.Task | None = None
        self._speaker = None
        self._writer = None
        self._reason: str | bool | None = False  # False: not checked yet

    # --- availability -------------------------------------------------------------------------

    def unavailable_reason(self) -> str | None:
        """Why the explainer cannot run on this server, or None when it can."""
        if self._reason is False:
            self._reason = self._check()
        return self._reason  # type: ignore[return-value]

    def _check(self) -> str | None:
        s = self.settings
        if not s.explainer_enabled:
            return "The paper explainer is switched off on this server."
        if not s.groq_api_key or not s.groq_api_key.get_secret_value().strip():
            return "The paper explainer needs a Groq API key on the server (GROQ_API_KEY)."
        missing = [m for m in (*REQUIRED_MODULES, *(("piper",) if s.explainer_tts == "piper" else ()))
                   if importlib.util.find_spec(m) is None]
        if missing:
            return "The paper explainer is not installed on this server (install the 'explainer' extra)."
        if not shutil.which(s.explainer_ffmpeg) or not shutil.which(s.explainer_ffprobe):
            return "The paper explainer needs ffmpeg on the server."
        return None

    # --- lifecycle ----------------------------------------------------------------------------

    async def start(self) -> None:
        # Jobs live in memory, so files from an earlier run can never be reached again.
        shutil.rmtree(self.root, ignore_errors=True)
        self._sweeper = asyncio.create_task(self._sweep_forever())

    async def stop(self) -> None:
        for t in [*self._tasks, *([self._sweeper] if self._sweeper else [])]:
            t.cancel()
        await asyncio.gather(*self._tasks, *([self._sweeper] if self._sweeper else []), return_exceptions=True)

    async def _sweep_forever(self) -> None:
        while True:
            await asyncio.sleep(60)
            self.sweep()

    def sweep(self, now: float | None = None) -> int:
        """Delete finished jobs older than the time-to-live. Returns how many went."""
        now = now or time.time()
        ttl = self.settings.explainer_ttl_minutes * 60
        old = [j for j in self.jobs.values() if j.finished and now - j.finished > ttl]
        for j in old:
            self.delete(j.id)
        return len(old)

    # --- jobs ---------------------------------------------------------------------------------

    def get(self, job_id: str) -> Job | None:
        return self.jobs.get(job_id) if JOB_ID.match(job_id) else None

    def delete(self, job_id: str) -> bool:
        job = self.jobs.pop(job_id, None)
        if job is None:
            return False
        for t in list(self._tasks):
            if t.get_name() == f"explainer:{job_id}":
                t.cancel()
        shutil.rmtree(job.dir, ignore_errors=True)
        return True

    def submit(self, pdf: bytes, client_ip: str) -> Job:
        waiting = sum(1 for j in self.jobs.values() if j.state in ("queued", "running"))
        if waiting >= self.settings.explainer_queue:
            raise Busy("Several videos are being made right now. Please try again in a few minutes.", 120)
        wait = self._quota.take(client_ip)
        if wait:
            raise Busy("You have made several videos in the last hour. Please try again later.", wait)
        job_id = secrets.token_urlsafe(24)
        job = Job(id=job_id, dir=self.root / job_id)
        job.dir.mkdir(parents=True, exist_ok=True)
        (job.dir / "upload.pdf").write_bytes(pdf)
        self.jobs[job_id] = job
        task = asyncio.create_task(self._run(job), name=f"explainer:{job_id}")
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return job

    def _deps(self, job: Job):
        from attune.explainer.graph import Deps
        from attune.explainer.render import RenderOptions, render_scene

        s = self.settings
        if self._writer is None:
            from attune.explainer.writer import GroqWriter

            assert s.groq_api_key is not None
            self._writer = GroqWriter(s.groq_api_key.get_secret_value(), s.groq_model, concurrency=s.explainer_llm_concurrency)
        if self._speaker is None:
            from attune.explainer.tts import PiperSpeaker, SilentSpeaker

            self._speaker = (PiperSpeaker(s.explainer_voice, s.cache_dir / "voices") if s.explainer_tts == "piper"
                             else SilentSpeaker())
        opts = RenderOptions(resolution=s.explainer_resolution, fps=s.explainer_fps, font=s.explainer_font,
                             prefix=tuple(s.explainer_render_prefix), timeout_s=s.explainer_render_timeout_s,
                             ffmpeg=s.explainer_ffmpeg, cache_dir=s.cache_dir / "explainer" / "tex")

        def progress(stage: str, value: float, message: str) -> None:
            job.stage, job.progress, job.message = stage, max(job.progress, round(value, 3)), message

        return Deps(writer=self._writer, speaker=self._speaker, workdir=job.dir, progress=progress,
                    render=lambda spec, workdir, name: render_scene(spec, workdir, name, opts),
                    max_pages=s.explainer_max_pages, max_chars=s.explainer_max_chars,
                    render_workers=s.explainer_render_workers, font=s.explainer_font,
                    ffmpeg=s.explainer_ffmpeg, ffprobe=s.explainer_ffprobe)

    async def _run(self, job: Job) -> None:
        from attune.explainer.graph import explain

        started = time.monotonic()
        try:
            async with self._slots:
                job.state, job.message = "running", "Starting"
                job.result = await explain(job.dir / "upload.pdf", self._deps(job))
            job.state, job.progress = "done", 1.0
            log.info("explainer job done in %.0fs (%d scenes, %.0fs of video)",
                     time.monotonic() - started, len(job.result.chapters), job.result.duration)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            job.state, job.error = "failed", friendly_error(exc)
            # The type and stage only: messages can quote the paper or upstream responses.
            log.warning("explainer job failed at %s: %s", job.stage, type(exc).__name__)
            for p in job.dir.glob("*"):
                if p.is_file():
                    p.unlink(missing_ok=True)
        finally:
            job.finished = time.time()
