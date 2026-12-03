"""Application factory."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from attune import __version__
from attune.api import errors
from attune.api.routes import discover, explainer, live, plan, programme, system
from attune.clock import Clock
from attune.config import Settings, get_settings
from attune.engine import Engine
from attune.explainer.jobs import ExplainerService
from attune.logging import configure_logging
from attune.middleware import AccessLog, BodyLimit, RateLimit, SecurityHeaders

DESCRIPTION = """
**Attune** plans CHI around *your interests* **and** *your energy*.

* **Stateless & private** — interests and energy settings travel with each request and are then
  forgotten. No accounts, no cookies, no analytics; IPs, queries and bodies are never logged.
* **Live** — follows the official programme feed, diffs every revision and streams changes (SSE).
* **Explainable** — every recommendation and every energy number says *why*.
* **Optimal** — day plans are solved exactly (dynamic programming) under your energy budget.
* **Offline-friendly** — ETag-cached programme bundle and int8 vectors for on-device use.
* **Paper explainer** — upload a PDF and an agent turns its key ideas into a short, narrated,
  animated video with captions (optional: needs a Groq key, the `explainer` extra and ffmpeg).

Programme data © ACM CHI, licensed under CC BY-NC-SA 4.0.
"""

TAGS = [
    {"name": "plan", "description": "Energy-aware day planning, change checks and calendar export."},
    {"name": "discover", "description": "Topics, hybrid search, recommendations, wildcards and people."},
    {"name": "programme", "description": "Sessions, items, what's on now, offline bundles."},
    {"name": "live & guide", "description": "Live updates and the plain-language first-timer guide."},
    {"name": "explainer", "description": "Upload a paper (PDF) and get a narrated, animated explainer video."},
    {"name": "system", "description": "Health, readiness and service metadata."},
]


def create_app(settings: Settings | None = None, *, engine: Engine | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await app.state.engine.start()
        await app.state.explainer.start()
        try:
            yield
        finally:
            await app.state.explainer.stop()
            await app.state.engine.stop()

    app = FastAPI(
        title="Attune API",
        version=__version__,
        summary="CHI, tuned to you — interests + energy, privately.",
        description=DESCRIPTION,
        openapi_tags=TAGS,
        lifespan=lifespan,
        docs_url="/docs" if settings.enable_docs else None,
        redoc_url="/redoc" if settings.enable_docs else None,
        openapi_url="/openapi.json" if settings.enable_docs else None,
        license_info={"name": "MIT"},
    )
    app.state.settings = settings
    app.state.engine = engine or Engine(settings)
    app.state.clock = Clock(settings.simulated_now)
    app.state.bundle_cache = {}
    app.state.explainer = ExplainerService(settings)

    errors.install(app)
    for module in (plan, discover, programme, live, explainer, system):
        app.include_router(module.router)

    # Added innermost → outermost.
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type", "If-None-Match"], expose_headers=["ETag", "X-Attune-Count", "X-Attune-Dim", "X-Attune-Model"],
        allow_credentials=False, max_age=600,
    )
    app.add_middleware(BodyLimit, max_bytes=settings.max_body_bytes,
                       overrides={explainer.UPLOAD_PATH: settings.explainer_max_mb * 1024 * 1024})
    app.add_middleware(RateLimit, per_minute=settings.rate_limit_per_minute)
    app.add_middleware(SecurityHeaders)
    app.add_middleware(AccessLog)
    return app


app = create_app()
