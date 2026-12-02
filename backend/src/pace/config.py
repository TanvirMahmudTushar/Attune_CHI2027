"""Runtime configuration (12-factor: everything via environment variables, prefix ``PACE_``)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PACE_", env_file=".env", extra="ignore")

    # --- Programme feed -------------------------------------------------------------------
    feed_base_url: str = "https://chidigitalexperience.org/data"
    edition: str = Field("chi2026", description="Feed edition: chi2023..chi2026, sandbox, chi2027")
    offline: bool = Field(False, description="Never touch the network; use the cached feed only")
    poll_interval_s: float = Field(60.0, description="How often to check version.json")
    feed_timeout_s: float = 30.0

    # --- Intelligence ---------------------------------------------------------------------
    embedder: Literal["auto", "fastembed", "lexical"] = "auto"
    embed_model: str = "snowflake/snowflake-arctic-embed-xs"

    # --- Storage --------------------------------------------------------------------------
    cache_dir: Path = BACKEND_ROOT / ".cache"

    # --- HTTP -----------------------------------------------------------------------------
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5173"]
    rate_limit_per_minute: int = 240
    max_body_bytes: int = 64 * 1024
    enable_docs: bool = True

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


@lru_cache
def get_settings() -> Settings:
    return Settings()
