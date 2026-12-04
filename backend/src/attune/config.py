"""Runtime configuration (12-factor: everything via environment variables, prefix ``ATTUNE_``)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ATTUNE_", env_file=".env", extra="ignore", populate_by_name=True)

    # --- Programme feed -------------------------------------------------------------------
    feed_base_url: str = "https://chidigitalexperience.org/data"
    edition: str = Field("chi2026", description="Feed edition: chi2023..chi2026, sandbox, chi2027")
    offline: bool = Field(False, description="Never touch the network; use the cached feed only")
    poll_interval_s: float = Field(60.0, description="How often to check version.json")
    feed_timeout_s: float = 30.0

    # --- Intelligence ---------------------------------------------------------------------
    embedder: Literal["auto", "fastembed", "lexical"] = "auto"
    embed_model: str = "snowflake/snowflake-arctic-embed-xs"
    embed_model_dir: Path | None = Field(None, description="Where the model is kept; default <cache_dir>/models")

    # --- Storage --------------------------------------------------------------------------
    cache_dir: Path = BACKEND_ROOT / ".cache"
    snapshot_file: Path | None = Field(
        None, description="A snapshot saved by `attune build --save`, served at start-up when it matches the cached feed"
    )

    # --- HTTP -----------------------------------------------------------------------------
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5173"]
    rate_limit_per_minute: int = 240
    max_body_bytes: int = 64 * 1024
    enable_docs: bool = True

    # --- Paper explainer (optional: install the "explainer" extra and ffmpeg) -------------------
    # The same key the app's Ask Attune uses works here, so one GROQ_API_KEY turns both on.
    groq_api_key: SecretStr | None = Field(None, validation_alias=AliasChoices("ATTUNE_GROQ_API_KEY", "GROQ_API_KEY"))
    groq_model: str = Field("openai/gpt-oss-120b", validation_alias=AliasChoices("ATTUNE_GROQ_MODEL", "GROQ_MODEL"))
    explainer_enabled: bool = True
    explainer_max_mb: int = Field(20, ge=1, le=100)
    explainer_max_pages: int = Field(60, ge=1)
    explainer_max_chars: int = Field(90_000, ge=5_000, description="Paper text sent to the model, at most")
    explainer_ttl_minutes: int = Field(120, ge=1, description="Finished videos are deleted after this long")
    explainer_concurrency: int = Field(1, ge=1, description="Videos made at the same time")
    explainer_queue: int = Field(4, ge=1, description="Videos waiting or in progress, at most")
    explainer_per_hour: int = Field(4, ge=0, description="Videos one client may start per hour (0: no limit)")
    explainer_llm_concurrency: int = Field(2, ge=1)
    explainer_render_workers: int = Field(2, ge=1, description="Scenes animated side by side")
    explainer_resolution: str = Field("1280x720", pattern=r"^\d{3,4}x\d{3,4}$")
    explainer_fps: int = Field(30, ge=12, le=60)
    explainer_font: str = Field("", description="Font for on-screen text; empty picks one for the platform")
    explainer_tts: Literal["piper", "silent"] = "piper"
    explainer_voice: str = "en_US-lessac-medium"
    voice_dir: Path | None = Field(None, description="Where Piper voices are kept; default <cache_dir>/voices")
    explainer_render_prefix: list[str] = Field(
        default_factory=list, description='Wraps each render, e.g. ["xvfb-run", "-a"] on a headless Linux server')
    explainer_render_timeout_s: float = 600.0
    explainer_ffmpeg: str = "ffmpeg"
    explainer_ffprobe: str = "ffprobe"

    # --- Demo / testing -------------------------------------------------------------------
    simulated_now: str | None = Field(
        None,
        description="ISO-8601 timestamp to pretend 'now' is (e.g. to demo a past programme live)",
    )

    @field_validator("poll_interval_s")
    @classmethod
    def _fair_use(cls, v: float) -> float:
        # The organisers ask for no more than one version.json poll every 30 seconds.
        return max(30.0, v)

    @property
    def feeds_dir(self) -> Path:
        return self.cache_dir / "feeds"

    @property
    def embeddings_dir(self) -> Path:
        return self.cache_dir / "embeddings"

    # Docker images ship the model and the voice (see backend/Dockerfile), so a container never has
    # to download them at start-up, where a stuck download once left the API without a programme.
    @property
    def models_dir(self) -> Path:
        return self.embed_model_dir or self.cache_dir / "models"

    @property
    def voices_dir(self) -> Path:
        return self.voice_dir or self.cache_dir / "voices"


@lru_cache
def get_settings() -> Settings:
    return Settings()
