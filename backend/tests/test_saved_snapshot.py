"""A snapshot saved at build time is served at start-up, with the model loading in the background."""

from __future__ import annotations

import hashlib
import threading
from pathlib import Path
from typing import Any

import numpy as np

from attune.feed.client import VersionInfo
from attune.intelligence.embedder import BackgroundEmbedder, EmbeddingCache
from attune.snapshot import build_snapshot, load_snapshot, save_snapshot


class HashEmbedder:
    """A deterministic stand-in for the ONNX model: same name and vectors on every load."""

    name = "fastembed:test-model"
    dim = 16

    def fit(self, corpus: list[str]) -> None:
        return None

    def _vec(self, text: str) -> np.ndarray:
        seed = int.from_bytes(hashlib.sha256(text.encode()).digest()[:4], "little")
        v = np.random.default_rng(seed).standard_normal(self.dim).astype(np.float32)
        return v / np.linalg.norm(v)

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        return np.vstack([self._vec(t) for t in texts]) if texts else np.zeros((0, self.dim), dtype=np.float32)

    def embed_query(self, text: str, kind: str = "search") -> np.ndarray:
        return self._vec(text)


def test_saved_snapshot_round_trip_and_background_embedder(tmp_path: Path, raw_feed: dict[str, Any]) -> None:
    version = VersionInfo("test", 1, None, None, None)
    emb = HashEmbedder()
    built = build_snapshot(raw_feed, version, emb, EmbeddingCache(tmp_path / "emb", emb.name), source="test")
    path = tmp_path / "snapshot.pkl"
    save_snapshot(built, path)

    # Another revision or another model: not served.
    assert load_snapshot(path, VersionInfo("test", 2, None, None, None), emb.name) is None
    assert load_snapshot(path, version, "fastembed:other") is None

    snap = load_snapshot(path, version, emb.name)
    assert snap is not None and snap.source == "saved"
    assert np.array_equal(snap.vectors, built.vectors) and len(snap.topics) == len(built.topics)

    # While the model loads, queries get no semantic vector (keyword search only)...
    gate = threading.Event()

    def slow() -> HashEmbedder:
        gate.wait(5)
        return HashEmbedder()

    snap.embedder = BackgroundEmbedder(slow, emb.name, int(snap.vectors.shape[1]))
    assert not snap.embedder.ready
    assert not snap.embed_text("haptics").any()
    # ...and once it is ready, the same vectors as the snapshot that was built.
    gate.set()
    assert snap.embedder.wait(5)
    assert np.allclose(snap.embed_text("haptics"), built.embed_text("haptics"))


def test_background_embedder_rejects_a_different_model() -> None:
    bg = BackgroundEmbedder(HashEmbedder, "fastembed:expected", 16)
    assert not bg.wait(5)  # loaded a model with another name: stays lexical, never mixes vectors


def test_engine_serves_the_saved_snapshot_without_building(tmp_path: Path, raw_feed: dict[str, Any], monkeypatch) -> None:
    import asyncio
    import json

    import attune.engine as engine_mod
    from attune.config import Settings
    from attune.engine import Engine

    emb = HashEmbedder()
    version = VersionInfo("test", 1, None, None, None)
    built = build_snapshot(raw_feed, version, emb, EmbeddingCache(tmp_path / "embeddings", emb.name), source="test")
    save_snapshot(built, tmp_path / "snapshot.pkl")
    feeds = tmp_path / "feeds"
    feeds.mkdir()
    (feeds / "test.json").write_text(json.dumps(raw_feed), encoding="utf-8")
    (feeds / "test.version.json").write_text(json.dumps({"edition": "test", "revision": 1}), encoding="utf-8")

    def no_build(*args: Any, **kwargs: Any) -> None:
        raise AssertionError("built a snapshot although a saved one matches")

    monkeypatch.setattr(engine_mod, "build_snapshot", no_build)
    monkeypatch.setattr(engine_mod, "create_embedder", lambda *a, **k: HashEmbedder())
    settings = Settings(edition="test", offline=True, embedder="fastembed", embed_model="test-model",
                        cache_dir=tmp_path, snapshot_file=tmp_path / "snapshot.pkl")

    async def run() -> None:
        engine = Engine(settings)
        await engine.start()
        assert await engine.wait_ready(10)
        snap = engine.snapshot
        assert snap is not None and snap.source == "saved" and len(snap.item_ids) == len(built.item_ids)
        assert isinstance(snap.embedder, BackgroundEmbedder) and snap.embedder.wait(5)
        await engine.stop()

    asyncio.run(run())
