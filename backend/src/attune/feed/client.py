"""Upstream feed access, following the organisers' documented update pattern.

* Poll ``version.json`` with a unique ``?t=`` (the host forces 10 minutes of browser caching).
* Only when ``revision`` moves, fetch the immutable ``revision_url`` (cacheable forever).
* Keep a local copy so the service starts instantly and survives upstream outages.
"""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from attune import __version__
from attune.logging import get_logger

log = get_logger("feed")

USER_AGENT = f"Attune/{__version__} (CHI Digital Experience Competition entry)"


@dataclass(frozen=True, slots=True)
class VersionInfo:
    edition: str
    revision: int | None
    generated_at: str | None
    revision_url: str | None
    latest_url: str | None
    message: str | None = None

    @classmethod
    def from_json(cls, edition: str, data: dict[str, Any]) -> VersionInfo:
        rev = data.get("revision")
        return cls(
            edition=str(data.get("edition") or edition),
            revision=int(rev) if isinstance(rev, int | str) and str(rev).isdigit() else None,
            generated_at=data.get("generated_at") if isinstance(data.get("generated_at"), str) else None,
            revision_url=data.get("revision_url") if isinstance(data.get("revision_url"), str) else None,
            latest_url=data.get("latest_url") if isinstance(data.get("latest_url"), str) else None,
            message=data.get("message") if isinstance(data.get("message"), str) else None,
        )


class FeedClient:
    def __init__(self, base_url: str, edition: str, cache_dir: Path, timeout_s: float = 30.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.edition = edition
        self.cache_dir = cache_dir
        self._http = httpx.AsyncClient(
            timeout=timeout_s, headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
            follow_redirects=True,
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    @property
    def _feed_path(self) -> Path:
        return self.cache_dir / f"{self.edition}.json"

    @property
    def _version_path(self) -> Path:
        return self.cache_dir / f"{self.edition}.version.json"

    async def fetch_version(self) -> VersionInfo:
        url = f"{self.base_url}/{self.edition}/version.json"
        resp = await self._http.get(url, params={"t": int(time.time() * 1000)}, headers={"Cache-Control": "no-store"})
        resp.raise_for_status()
        return VersionInfo.from_json(self.edition, resp.json())

    async def fetch_programme(self, version: VersionInfo) -> dict[str, Any]:
        url = version.revision_url or version.latest_url or f"{self.base_url}/{self.edition}/latest.json"
        resp = await self._http.get(url)
        resp.raise_for_status()
        raw = resp.json()
        if not isinstance(raw, dict) or "sessions" not in raw or "contents" not in raw:
            raise ValueError("feed response is not a programme document")
        self._store(raw, version)
        return raw

    def _store(self, raw: dict[str, Any], version: VersionInfo) -> None:
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = self._feed_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self._feed_path)
        self._version_path.write_text(json.dumps({
            "edition": version.edition, "revision": version.revision, "generated_at": version.generated_at,
            "revision_url": version.revision_url, "latest_url": version.latest_url, "message": version.message,
        }), encoding="utf-8")

    def load_cached_version(self) -> VersionInfo | None:
        """The cached feed's version alone, without parsing the (large) programme document."""
        if not self._feed_path.exists() or not self._version_path.exists():
            return None
        try:
            return VersionInfo.from_json(self.edition, json.loads(self._version_path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            return None

    def load_cached(self) -> tuple[dict[str, Any], VersionInfo] | None:
        if not self._feed_path.exists():
            return None
        try:
            raw = json.loads(self._feed_path.read_text(encoding="utf-8"))
            meta = json.loads(self._version_path.read_text(encoding="utf-8")) if self._version_path.exists() else {}
            return raw, VersionInfo.from_json(self.edition, meta)
        except (OSError, ValueError) as exc:
            log.warning("cached feed unreadable (%s); ignoring it", exc)
            return None
