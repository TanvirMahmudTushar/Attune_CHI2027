"""Pure-ASGI middleware (no BaseHTTPMiddleware, so streaming/SSE is never buffered).

* SecurityHeaders — strict defaults for an API that serves JSON only.
* BodyLimit — rejects oversized bodies before they reach the app (a few POST paths, such as the
  paper upload, may have a larger limit of their own).
* RateLimit — sliding window per client. The client key is an HMAC of the IP with a random salt that
  lives only in memory and rotates every 24 h: IPs are never stored, logged or recoverable.
* AccessLog — method, path, status, latency. No IPs, no query strings, no bodies, no user agents.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from collections import deque

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from attune.logging import get_logger

access_log = get_logger("access")

SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"no-referrer"),
    (b"x-frame-options", b"DENY"),
    (b"cross-origin-resource-policy", b"cross-origin"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=(), interest-cohort=()"),
    (b"strict-transport-security", b"max-age=31536000; includeSubDomains"),
]
DOCS_PATHS = ("/docs", "/redoc", "/openapi.json")
API_CSP = b"default-src 'none'; frame-ancestors 'none'"
# Swagger UI needs its CDN assets; scope the relaxation to the docs pages only.
DOCS_CSP = (b"default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
            b"style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: https://fastapi.tiangolo.com; "
            b"frame-ancestors 'none'")


async def _send_problem(send: Send, status: int, title: str, detail: str, extra_headers: list[tuple[bytes, bytes]] | None = None) -> None:
    body = json.dumps({"type": "about:blank", "title": title, "status": status, "detail": detail}).encode()
    headers = [(b"content-type", b"application/problem+json"), (b"content-length", str(len(body)).encode())]
    await send({"type": "http.response.start", "status": status, "headers": headers + (extra_headers or [])})
    await send({"type": "http.response.body", "body": body})


class SecurityHeaders:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        csp = DOCS_CSP if scope["path"].startswith(DOCS_PATHS) else API_CSP

        async def wrapped(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {k.lower() for k, _ in headers}
                headers += [h for h in SECURITY_HEADERS if h[0] not in present]
                headers.append((b"content-security-policy", csp))
                if scope["method"] != "GET" and b"cache-control" not in present:
                    headers.append((b"cache-control", b"no-store"))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, wrapped)


class BodyLimit:
    def __init__(self, app: ASGIApp, max_bytes: int, overrides: dict[str, int] | None = None) -> None:
        self.app = app
        self.max_bytes = max_bytes
        self.overrides = overrides or {}  # exact POST path → its own limit

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        limit = self.overrides.get(scope["path"], self.max_bytes) if scope["method"] == "POST" else self.max_bytes
        for k, v in scope.get("headers", []):
            if k == b"content-length" and v.isdigit() and int(v) > limit:
                return await _send_problem(send, 413, "Request too large", f"Bodies are limited to {limit} bytes.")
        received = 0

        async def limited() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise _TooLarge
            return message

        try:
            await self.app(scope, limited, send)
        except _TooLarge:
            await _send_problem(send, 413, "Request too large", f"Bodies are limited to {limit} bytes.")


class _TooLarge(Exception):
    pass


class RateLimit:
    def __init__(self, app: ASGIApp, per_minute: int, exempt: tuple[str, ...] = ("/health", "/ready")) -> None:
        self.app = app
        self.per_minute = per_minute
        self.exempt = exempt
        self._hits: dict[str, deque[float]] = {}
        self._salt = secrets.token_bytes(32)
        self._salt_born = time.monotonic()
        self._last_sweep = time.monotonic()

    def _key(self, scope: Scope) -> str:
        if time.monotonic() - self._salt_born > 86_400:
            self._salt, self._salt_born, self._hits = secrets.token_bytes(32), time.monotonic(), {}
        client = scope.get("client")
        ip = (client[0] if client else "unknown").encode()
        return hmac.new(self._salt, ip, hashlib.sha256).hexdigest()[:16]

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or self.per_minute <= 0 or scope["path"].startswith(self.exempt):
            return await self.app(scope, receive, send)
        now = time.monotonic()
        if now - self._last_sweep > 60:  # drop idle clients so memory stays bounded
            self._hits = {k: v for k, v in self._hits.items() if v and now - v[-1] < 60}
            self._last_sweep = now
        window = self._hits.setdefault(self._key(scope), deque())
        while window and now - window[0] > 60:
            window.popleft()
        if len(window) >= self.per_minute:
            retry = max(1, int(60 - (now - window[0])))
            return await _send_problem(send, 429, "Too many requests", "Please slow down and try again shortly.",
                                       [(b"retry-after", str(retry).encode())])
        window.append(now)
        await self.app(scope, receive, send)


class AccessLog:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        start = time.perf_counter()
        status = 500

        async def wrapped(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, wrapped)
        finally:
            access_log.info("%s %s %d %.1fms", scope["method"], scope["path"], status, (time.perf_counter() - start) * 1000)
