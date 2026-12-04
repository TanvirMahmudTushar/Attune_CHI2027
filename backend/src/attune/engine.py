"""The live engine: loads the programme, keeps it fresh, and broadcasts changes.

Lifecycle
1. Start serving immediately; build the first snapshot from the local cache in the background.
2. Poll ``version.json`` (fair use: ≥30 s, default 60 s). On a new revision, fetch, rebuild off the
   event loop, diff against the previous snapshot, swap atomically, and publish the changes.
3. Failures back off exponentially and never take the service down: the last good snapshot stays live.
"""

from __future__ import annotations

import asyncio
import contextlib
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from attune.config import Settings
from attune.feed.client import FeedClient, VersionInfo
from attune.feed.diff import Change, diff_programmes
from attune.intelligence.embedder import (
    BackgroundEmbedder,
    Embedder,
    EmbeddingCache,
    LexicalEmbedder,
    create_embedder,
)
from attune.logging import get_logger
from attune.snapshot import Snapshot, build_snapshot, load_snapshot

log = get_logger("engine")


@dataclass(frozen=True, slots=True)
class RevisionEvent:
    from_revision: int | None
    to_revision: int | None
    generated_at: str | None
    at_ms: int
    changes: tuple[Change, ...]


class UpdateHub:
    """In-process pub/sub for Server-Sent Events subscribers."""

    def __init__(self, max_queue: int = 32) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._max_queue = max_queue

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(self._max_queue)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(q)

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    def publish(self, event: dict[str, Any]) -> None:
        for q in list(self._subscribers):
            with contextlib.suppress(asyncio.QueueFull):  # slow consumer: drop, client will resync
                q.put_nowait(event)


@dataclass(slots=True)
class EngineStatus:
    state: str = "starting"  # starting | building | ready | degraded
    last_error: str | None = None
    last_poll_ms: int | None = None
    last_success_ms: int | None = None
    consecutive_failures: int = 0
    history: deque[RevisionEvent] = field(default_factory=lambda: deque(maxlen=50))


class Engine:
    def __init__(self, settings: Settings, *, embedder: Embedder | None = None) -> None:
        self.settings = settings
        self.hub = UpdateHub()
        self.status = EngineStatus()
        self._snapshot: Snapshot | None = None
        self._embedder = embedder
        self._cache: EmbeddingCache | None = None
        self._client = FeedClient(settings.feed_base_url, settings.edition, settings.feeds_dir, settings.feed_timeout_s)
        self._task: asyncio.Task[None] | None = None
        self._build_lock = asyncio.Lock()
        self._ready = asyncio.Event()

    # ---- public ---------------------------------------------------------------------------------
    @property
    def snapshot(self) -> Snapshot | None:
        return self._snapshot

    async def start(self) -> None:
        self._task = asyncio.create_task(self._run(), name="attune-engine")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
        await self._client.aclose()

    async def wait_ready(self, timeout: float | None = None) -> bool:
        try:
            await asyncio.wait_for(self._ready.wait(), timeout)
            return True
        except TimeoutError:
            return False

    async def load_raw(self, raw: dict[str, Any], version: VersionInfo, source: str) -> RevisionEvent | None:
        """Build and swap in a snapshot from a raw feed document (also used by tests)."""
        async with self._build_lock:
            embedder = await self._ensure_embedder()
            self.status.state = "building" if self._snapshot is None else self.status.state
            new = await asyncio.to_thread(build_snapshot, raw, version, embedder, self._cache, source=source)
            old = self._snapshot
            self._snapshot = new
            self.status.state = "ready"
            self._ready.set()
            if old is None:
                return None
            changes = await asyncio.to_thread(diff_programmes, old.programme, new.programme, new.fmt_time)
            event = RevisionEvent(old.revision, new.revision, version.generated_at, int(time.time() * 1000), tuple(changes))
            self.status.history.append(event)
            self.hub.publish({
                "type": "revision", "from_revision": event.from_revision, "to_revision": event.to_revision,
                "generated_at": event.generated_at, "change_count": len(changes),
                "changes": [{"uid": c.uid, "kind": c.kind.value, "title": c.title, "message": c.message} for c in changes[:200]],
            })
            log.info("revision %s → %s: %d changes", event.from_revision, event.to_revision, len(changes))
            return event

    async def poll_once(self) -> bool:
        """Check upstream once. Returns True if a new revision was loaded."""
        self.status.last_poll_ms = int(time.time() * 1000)
        version = await self._client.fetch_version()
        current = self._snapshot.revision if self._snapshot else None
        if self._snapshot is not None and version.revision is not None and version.revision == current:
            self.status.last_success_ms = self.status.last_poll_ms
            return False
        raw = await self._client.fetch_programme(version)
        await self.load_raw(raw, version, source="remote")
        self.status.last_success_ms = int(time.time() * 1000)
        return True

    # ---- internals ----------------------------------------------------------------------------------
    async def _ensure_embedder(self) -> Embedder:
        if self._embedder is None:
            s = self.settings
            self._embedder = await asyncio.to_thread(create_embedder, s.embedder, s.embed_model, s.models_dir)
        if self._cache is None and not isinstance(self._embedder, LexicalEmbedder):
            self._cache = EmbeddingCache(self.settings.embeddings_dir, self._embedder.name)
        return self._embedder

    async def _load_saved(self, version: VersionInfo) -> bool:
        """Serve a snapshot saved at build time, loading the embedding model in the background."""
        s = self.settings
        if s.snapshot_file is None or self._embedder is not None or s.embedder == "lexical":
            return False
        name = f"fastembed:{s.embed_model}"
        snap = await asyncio.to_thread(load_snapshot, s.snapshot_file, version, name)
        if snap is None:
            return False
        snap.embedder = BackgroundEmbedder(lambda: create_embedder(s.embedder, s.embed_model, s.models_dir), name, int(snap.vectors.shape[1]))
        self._embedder = snap.embedder
        self._cache = EmbeddingCache(s.embeddings_dir, name)
        async with self._build_lock:
            self._snapshot = snap
            self.status.state = "ready"
            self._ready.set()
        log.info("serving saved snapshot %s rev=%s", version.edition, version.revision)
        return True

    async def _run(self) -> None:
        served = False
        if self.settings.snapshot_file is not None:
            version = await asyncio.to_thread(self._client.load_cached_version)
            if version is not None:
                try:
                    served = await self._load_saved(version)
                except Exception as exc:  # an unreadable saved snapshot: build from the feed instead
                    log.exception("failed to load saved snapshot: %s", exc)
        cached = None if served else await asyncio.to_thread(self._client.load_cached)
        if cached:
            raw, version = cached
            try:
                await self.load_raw(raw, version, source="cache")
            except Exception as exc:  # a corrupt cache must not prevent a fresh fetch
                log.exception("failed to build from cache: %s", exc)
                self.status.last_error = f"cache: {type(exc).__name__}"
        if self.settings.offline:
            if not cached and not served:
                self.status.state = "degraded"
                self.status.last_error = "offline mode and no cached feed"
            return
        delay = 0.0
        while True:
            if delay:
                await asyncio.sleep(delay)
            try:
                await self.poll_once()
                self.status.consecutive_failures = 0
                self.status.last_error = None
                if self._snapshot is not None:
                    self.status.state = "ready"
                delay = self.settings.poll_interval_s
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.status.consecutive_failures += 1
                self.status.last_error = f"{type(exc).__name__}: {str(exc)[:200]}"
                self.status.state = "degraded" if self._snapshot is None else "ready"
                delay = min(self.settings.poll_interval_s * 2 ** min(self.status.consecutive_failures, 5), 1800)
                log.warning("poll failed (%s); retrying in %.0fs", self.status.last_error, delay)
