"""Text embeddings with a pluggable backend and an incremental on-disk cache.

* :class:`FastEmbedder` — ``snowflake-arctic-embed-xs`` (23M params) via ONNX Runtime, no PyTorch.
  The same model family runs in browsers via Transformers.js, so server and on-device vectors can
  agree.
* :class:`LexicalEmbedder` — TF-IDF → truncated SVD (latent semantic analysis). Deterministic, needs
  no download; used in tests and as an automatic fallback when the model can't be fetched.

Vectors are L2-normalised float32, so cosine similarity is a dot product.
"""

from __future__ import annotations

import hashlib
import re
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Literal, Protocol

import numpy as np

from attune.cpus import cpu_quota
from attune.logging import get_logger

log = get_logger("embedder")

QueryKind = Literal["search", "document"]


def _normalise(m: np.ndarray) -> np.ndarray:
    m = np.asarray(m, dtype=np.float32)
    norms = np.linalg.norm(m, axis=-1, keepdims=True)
    norms[norms == 0] = 1.0
    return m / norms


class Embedder(Protocol):
    name: str
    dim: int

    def fit(self, corpus: list[str]) -> None: ...
    def embed_documents(self, texts: list[str]) -> np.ndarray: ...
    def embed_query(self, text: str, kind: QueryKind = "search") -> np.ndarray: ...


class FastEmbedder:
    # Snowflake arctic-embed models expect this prefix on *queries* only.
    _QUERY_PREFIX = "Represent this sentence for searching relevant passages: "

    def __init__(self, model: str, models_dir: Path) -> None:
        from fastembed import TextEmbedding  # optional dependency

        # ONNX Runtime sizes its threads by the host's cores, not the container's quota (see cpus.py).
        self._model = TextEmbedding(model_name=model, cache_dir=str(models_dir), threads=cpu_quota())
        self.name = f"fastembed:{model}"
        self.dim = int(self._model.embedding_size) if hasattr(self._model, "embedding_size") else 0
        self._uses_prefix = "arctic-embed" in model
        if not self.dim:
            self.dim = int(self.embed_documents(["probe"]).shape[1])

    def fit(self, corpus: list[str]) -> None:  # pretrained: nothing to fit
        return None

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        # Small batches: attention memory grows with batch x tokens², and ONNX Runtime keeps its
        # peak allocation. At 64, a cold start (embedding the whole programme) peaked near 1.8 GB;
        # at 4 it peaks near 420 MB (fits a 512 MB instance) and is faster on a CPU, not slower.
        return _normalise(np.vstack(list(self._model.embed(texts, batch_size=4))))

    def embed_query(self, text: str, kind: QueryKind = "search") -> np.ndarray:
        if kind == "search" and self._uses_prefix:
            text = self._QUERY_PREFIX + text
        return _normalise(np.vstack(list(self._model.embed([text]))))[0]


class BackgroundEmbedder:
    """Loads a slow embedder in a background thread, so the API can serve a saved snapshot at once.

    On a tenth of a CPU (Render's free plan) loading the ONNX model takes minutes. Until it is
    ready, :attr:`ready` is False and :meth:`Snapshot.embed_text` gives queries no semantic vector,
    so search ranks by keywords alone for that short while. Embedding documents waits for the model.
    """

    def __init__(self, factory: Callable[[], Embedder], name: str, dim: int) -> None:
        self.name = name
        self.dim = dim
        self._inner: Embedder | None = None
        self._error: BaseException | None = None
        self._done = threading.Event()
        threading.Thread(target=self._load, args=(factory,), name="attune-embedder", daemon=True).start()

    def _load(self, factory: Callable[[], Embedder]) -> None:
        try:
            inner = factory()
            if inner.name != self.name:  # vectors from another model would not be comparable
                raise RuntimeError(f"expected {self.name}, loaded {inner.name}")
            self._inner = inner
            log.info("embedder ready in the background: %s", inner.name)
        except BaseException as exc:  # keep serving lexically rather than crash
            self._error = exc
            log.error("background embedder failed: %s", exc)
        finally:
            self._done.set()

    @property
    def ready(self) -> bool:
        return self._inner is not None

    def wait(self, timeout: float | None = None) -> bool:
        self._done.wait(timeout)
        return self.ready

    def _get(self) -> Embedder:
        self._done.wait()
        if self._inner is None:
            raise RuntimeError(f"embedder {self.name} is unavailable") from self._error
        return self._inner

    def fit(self, corpus: list[str]) -> None:
        self._get().fit(corpus)

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        return self._get().embed_documents(texts)

    def embed_query(self, text: str, kind: QueryKind = "search") -> np.ndarray:
        return self._get().embed_query(text, kind=kind)


class LexicalEmbedder:
    def __init__(self, dim: int = 256) -> None:
        self.name = "lexical:tfidf-lsa"
        self._target_dim = dim
        self.dim = dim
        self._vectorizer = None
        self._svd = None

    def fit(self, corpus: list[str]) -> None:
        from sklearn.decomposition import TruncatedSVD
        from sklearn.feature_extraction.text import TfidfVectorizer

        self._vectorizer = TfidfVectorizer(
            sublinear_tf=True, ngram_range=(1, 2), min_df=1 if len(corpus) < 50 else 2,
            max_df=0.6, stop_words="english", strip_accents="unicode", max_features=40_000,
        )
        x = self._vectorizer.fit_transform(corpus)
        self.dim = max(2, min(self._target_dim, x.shape[0] - 1, x.shape[1] - 1))
        self._svd = TruncatedSVD(n_components=self.dim, random_state=0)
        self._svd.fit(x)

    def _transform(self, texts: list[str]) -> np.ndarray:
        if self._vectorizer is None or self._svd is None:
            raise RuntimeError("LexicalEmbedder.fit() must be called first")
        return _normalise(self._svd.transform(self._vectorizer.transform(texts)))

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        return self._transform(texts)

    def embed_query(self, text: str, kind: QueryKind = "search") -> np.ndarray:
        return self._transform([text])[0]


def create_embedder(kind: str, model: str, models_dir: Path) -> Embedder:
    if kind in ("auto", "fastembed"):
        try:
            emb = FastEmbedder(model, models_dir)
            log.info("embedder ready: %s (dim=%d)", emb.name, emb.dim)
            return emb
        except Exception as exc:  # missing extra, offline, corrupt download...
            if kind == "fastembed":
                raise
            log.warning("fastembed unavailable (%s); falling back to lexical embeddings", exc)
    return LexicalEmbedder()


class EmbeddingCache:
    """Per-text vector cache keyed by (model, sha1(text)).

    When a new programme revision arrives, only changed or new abstracts are re-embedded.
    Lexical embeddings are corpus-dependent and therefore never cached.
    """

    def __init__(self, directory: Path, model_name: str) -> None:
        slug = re.sub(r"[^a-zA-Z0-9]+", "_", model_name).strip("_")
        self._path = directory / f"{slug}.npz"
        self._vectors: dict[str, np.ndarray] = {}
        if self._path.exists():
            try:
                with np.load(self._path) as data:
                    self._vectors = dict(zip(data["keys"].tolist(), data["vectors"], strict=True))
            except Exception as exc:
                log.warning("ignoring unreadable embedding cache %s: %s", self._path, exc)

    @staticmethod
    def key(text: str) -> str:
        return hashlib.sha1(text.encode("utf-8")).hexdigest()

    def embed(self, embedder: Embedder, texts: list[str]) -> tuple[np.ndarray, int]:
        keys = [self.key(t) for t in texts]
        missing = [i for i, k in enumerate(keys) if k not in self._vectors]
        if missing:
            fresh = embedder.embed_documents([texts[i] for i in missing])
            for i, vec in zip(missing, fresh, strict=True):
                self._vectors[keys[i]] = vec
            self._save()
        matrix = np.vstack([self._vectors[k] for k in keys]) if keys else np.zeros((0, embedder.dim))
        return matrix.astype(np.float32), len(missing)

    def _save(self) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self._path.with_suffix(".tmp.npz")
        np.savez(tmp, keys=np.array(list(self._vectors.keys())), vectors=np.vstack(list(self._vectors.values())))
        tmp.replace(self._path)
