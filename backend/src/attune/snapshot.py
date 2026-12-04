"""An immutable, fully-indexed view of one programme revision.

Building a snapshot is CPU-heavy (normalise → embed → cluster → index) and happens off the event
loop. Requests always read one complete snapshot; a new revision is swapped in atomically.
"""

from __future__ import annotations

import pickle
import time
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, tzinfo
from pathlib import Path
from typing import Any

import numpy as np

from attune.domain.formats import Format
from attune.domain.models import Item, Programme, Unit
from attune.feed.client import VersionInfo
from attune.feed.normalize import conference_tz, normalize
from attune.intelligence.embedder import Embedder, EmbeddingCache, LexicalEmbedder, QueryKind
from attune.intelligence.recommend import Profile, Seed, SeedKind
from attune.intelligence.search import HybridIndex
from attune.intelligence.topics import Topic, discover_topics, keyphrases
from attune.logging import get_logger

log = get_logger("snapshot")

ITEM_FIELD_WEIGHTS = {"title": 3.0, "authors": 2.5, "type": 1.0, "affiliations": 1.0, "session": 1.2, "abstract": 1.0}


def _renorm(m: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(m, axis=-1, keepdims=True)
    norms[norms == 0] = 1.0
    return (m / norms).astype(np.float32)


def _doc(item: Item) -> str:
    body = item.abstract[:1500] if item.abstract else item.type_name
    return f"{item.title}. {body}"


@dataclass(slots=True)
class Snapshot:
    programme: Programme
    version: VersionInfo
    source: str
    embedder: Embedder
    item_ids: np.ndarray
    row_of: dict[int, int]
    vectors: np.ndarray
    item_terms: list[tuple[str, ...]]
    topics: list[Topic]
    item_topic: np.ndarray
    unit_uids: list[str]
    unit_row: dict[str, int]
    unit_vectors: np.ndarray
    item_index: HybridIndex
    unit_index: HybridIndex
    tz: tzinfo
    built_at_ms: int
    center: np.ndarray  # corpus mean removed from every vector (see build_snapshot)
    item_formats: np.ndarray  # format value per item row
    item_days: list[frozenset[str]]  # days on which each item can be attended
    stats: dict[str, Any] = field(default_factory=dict)

    # ---- time helpers (always the conference's time zone) -----------------------------------
    def local(self, ms: int) -> datetime:
        return datetime.fromtimestamp(ms / 1000, tz=UTC).astimezone(self.tz)

    def iso(self, ms: int) -> str:
        return self.local(ms).isoformat()

    def fmt_time(self, ms: int) -> str:
        d = self.local(ms)
        return f"{d:%a} {d.day} {d:%b}, {d:%H:%M}"

    def time_label(self, unit: Unit) -> str:
        a, b = self.local(unit.start_ms), self.local(unit.end_ms)
        return f"{a:%a} {a.day} {a:%b} · {a:%H:%M}–{b:%H:%M}"

    @property
    def revision(self) -> int | None:
        return self.version.revision

    def embed_text(self, text: str, kind: QueryKind = "search") -> np.ndarray:
        """Embed a query in the same centred space as the item vectors.

        While a background embedder is still loading, the query gets no semantic vector (zeros),
        so similarity adds nothing and search ranks by keywords alone.
        """
        if not getattr(self.embedder, "ready", True):
            return np.zeros(self.vectors.shape[1], dtype=np.float32)
        v = self.embedder.embed_query(text, kind=kind) - self.center
        n = float(np.linalg.norm(v))
        return (v / n if n else v).astype(np.float32)

    # ---- lookups ---------------------------------------------------------------------------------
    def topic_of(self, item_id: int) -> Topic | None:
        row = self.row_of.get(item_id)
        if row is None or not self.topics:
            return None
        return self.topics[int(self.item_topic[row])]

    def item_mask(
        self,
        *,
        formats: set[Format] | None = None,
        days: set[str] | None = None,
        exclude: set[int] | None = None,
        scheduled_only: bool = True,
    ) -> np.ndarray:
        mask = np.ones(len(self.item_ids), dtype=bool)
        if scheduled_only:
            mask &= np.array([bool(d) for d in self.item_days], dtype=bool)
        if formats:
            mask &= np.isin(self.item_formats, [f.value for f in formats])
        if days:
            mask &= np.array([not d.isdisjoint(days) for d in self.item_days], dtype=bool)
        if exclude:
            mask &= ~np.isin(self.item_ids, list(exclude))
        return mask

    def build_profile(
        self, item_ids: list[int], topic_ids: list[int], text: str | None, avoid_item_ids: list[int]
    ) -> tuple[Profile, list[str]]:
        """Turn what the person told us into vectors. Unknown ids are reported, never fatal."""
        seeds: list[Seed] = []
        vecs: list[np.ndarray] = []
        ignored: list[str] = []
        for iid in dict.fromkeys(item_ids):
            row = self.row_of.get(iid)
            if row is None:
                ignored.append(f"item {iid}")
                continue
            seeds.append(Seed(SeedKind.ITEM, iid, self.programme.items[iid].title, self.item_terms[row]))
            vecs.append(self.vectors[row])
        for tid in dict.fromkeys(topic_ids):
            if not 0 <= tid < len(self.topics):
                ignored.append(f"topic {tid}")
                continue
            t = self.topics[tid]
            seeds.append(Seed(SeedKind.TOPIC, tid, t.label, t.terms))
            vecs.append(t.centroid)
        if text and text.strip():
            # Processed in memory for this request only. Never stored, never logged.
            seeds.append(Seed(SeedKind.TEXT, None, "what you wrote", (text[:5000],)))
            vecs.append(self.embed_text(text[:5000], kind="document"))
        neg = [self.vectors[self.row_of[i]] for i in dict.fromkeys(avoid_item_ids) if i in self.row_of]
        dim = self.vectors.shape[1]
        return (
            Profile(
                tuple(seeds),
                np.vstack(vecs).astype(np.float32) if vecs else np.zeros((0, dim), np.float32),
                np.vstack(neg).astype(np.float32) if neg else np.zeros((0, dim), np.float32),
            ),
            ignored,
        )


def build_snapshot(
    raw: dict[str, Any], version: VersionInfo, embedder: Embedder, cache: EmbeddingCache | None, *, source: str
) -> Snapshot:
    t0 = time.perf_counter()
    programme = normalize(raw)
    t_norm = time.perf_counter()

    items = list(programme.items.values())
    item_ids = np.array([i.id for i in items], dtype=np.int64)
    docs = [_doc(i) for i in items]

    unit_list = sorted(programme.units.values(), key=lambda u: (u.start_ms, u.uid))
    textual_units = [u for u in unit_list if not u.item_ids]
    unit_docs = [f"{u.title}. {u.description}" for u in textual_units]

    if isinstance(embedder, LexicalEmbedder):
        # Lexical vectors depend on the corpus: give each snapshot its own fitted instance so a
        # background rebuild never mutates the embedder live requests are using.
        embedder = LexicalEmbedder()
        embedder.fit(docs + unit_docs)
        vectors = embedder.embed_documents(docs)
        unit_text_vecs = embedder.embed_documents(unit_docs)
        fresh = len(docs) + len(unit_docs)
    else:
        assert cache is not None
        all_vecs, fresh = cache.embed(embedder, docs + unit_docs)
        vectors, unit_text_vecs = all_vecs[: len(docs)], all_vecs[len(docs):]
    t_embed = time.perf_counter()

    # Mean-centring: compact embedding models put every text in a narrow cone (cosines ~0.7 for
    # anything), and generic blurbs ("Join us for the awards...") sit near *everything* (hubness).
    # Removing the shared component spreads similarities out and kills the hubs.
    center = vectors.mean(axis=0) if len(vectors) else np.zeros(vectors.shape[1], dtype=np.float32)
    vectors = _renorm(vectors - center)
    unit_text_vecs = _renorm(unit_text_vecs - center) if len(unit_text_vecs) else unit_text_vecs
    if len(unit_text_vecs):  # same rule for sessions/events described only by a short title
        unit_words = np.array([len(d.split()) for d in unit_docs], dtype=np.float32)
        unit_text_vecs = unit_text_vecs * np.clip(0.55 + 0.45 * unit_words / 40.0, 0.55, 1.0)[:, None]
    cluster_vectors = vectors
    # Items with almost no text (a title and no abstract) can't be matched reliably: keep them
    # findable, but shrink their vectors so they never outrank real content on noise.
    words = np.array([len(i.abstract.split()) for i in items], dtype=np.float32)
    item_weight = np.clip(0.55 + 0.45 * words / 40.0, 0.55, 1.0).astype(np.float32)
    vectors = (vectors * item_weight[:, None]).astype(np.float32)

    row_of = {int(iid): r for r, iid in enumerate(item_ids.tolist())}
    unit_vectors = np.zeros((len(unit_list), vectors.shape[1]), dtype=np.float32)
    text_row = {u.uid: k for k, u in enumerate(textual_units)}
    for r, u in enumerate(unit_list):
        rows = [row_of[i] for i in u.item_ids if i in row_of]
        if rows:
            v = vectors[rows].mean(axis=0)
            n = np.linalg.norm(v)
            unit_vectors[r] = v / n if n else v
        else:  # already centred, normalised and confidence-weighted: keep the weight
            unit_vectors[r] = unit_text_vecs[text_row[u.uid]] if len(unit_text_vecs) else 0.0

    terms = keyphrases(docs)
    topics, assignment = discover_topics(item_ids.tolist(), docs, cluster_vectors)
    t_topics = time.perf_counter()

    item_fields = []
    for item in items:
        sessions = " ".join(programme.units[u].title for u in item.unit_uids if u in programme.units)
        item_fields.append({
            "title": item.title,
            "authors": " ".join(a.name for a in item.authors),
            "affiliations": " ".join(dict.fromkeys(a.institution for a in item.authors if a.institution)),
            "type": item.type_name,
            "session": sessions,
            "abstract": item.abstract,
        })
    item_index = HybridIndex(item_fields, ITEM_FIELD_WEIGHTS)
    unit_index = HybridIndex([{"title": u.title, "description": u.description} for u in unit_list],
                             {"title": 3.0, "description": 1.0})
    t_index = time.perf_counter()

    stats = {
        "embedder": embedder.name,
        "dim": int(vectors.shape[1]),
        "new_embeddings": int(fresh),
        "timings_ms": {
            "normalise": round((t_norm - t0) * 1000),
            "embed": round((t_embed - t_norm) * 1000),
            "topics": round((t_topics - t_embed) * 1000),
            "index": round((t_index - t_topics) * 1000),
            "total": round((t_index - t0) * 1000),
        },
    }
    log.info("snapshot %s rev=%s built in %sms (%s, %d new embeddings)", version.edition,
             version.revision, stats["timings_ms"]["total"], embedder.name, fresh)
    return Snapshot(
        programme=programme, version=version, source=source, embedder=embedder, item_ids=item_ids,
        row_of=row_of, vectors=vectors, item_terms=terms, topics=topics, item_topic=assignment,
        unit_uids=[u.uid for u in unit_list], unit_row={u.uid: r for r, u in enumerate(unit_list)},
        unit_vectors=unit_vectors, item_index=item_index, unit_index=unit_index,
        tz=conference_tz(programme.conference.timezone, None), built_at_ms=int(time.time() * 1000),
        center=center.astype(np.float32),
        item_formats=np.array([i.format.value for i in items], dtype=object),
        item_days=[
            frozenset(programme.units[u].day for u in i.unit_uids
                      if u in programme.units and programme.units[u].attendable)
            for i in items
        ],
        stats=stats,
    )


# ---- saved snapshots ---------------------------------------------------------------------------------
# A snapshot built into a container image at build time (see backend/Dockerfile.render), so start-up
# on a small instance loads it in seconds instead of rebuilding topics and indexes for minutes. The
# file is made by `attune build --save` from the image's own feed: a trusted file, never user input.

def save_snapshot(snap: Snapshot, path: Path) -> None:
    """Write a snapshot without its embedder (a model is not data); the loader attaches one."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("wb") as f:
        pickle.dump(replace(snap, embedder=None), f, protocol=pickle.HIGHEST_PROTOCOL)  # type: ignore[arg-type]
    tmp.replace(path)


def load_snapshot(path: Path, version: VersionInfo, embedder_name: str) -> Snapshot | None:
    """Load a saved snapshot if it was built from this feed revision with this model.

    The snapshot comes back without an embedder: attach one with the same name and
    ``snap.vectors.shape[1]`` dimensions before serving it.
    """
    if not path.is_file():
        return None
    with path.open("rb") as f:
        snap: Snapshot = pickle.load(f)  # a trusted file, built into the image
    same_feed = snap.version.edition == version.edition and snap.version.revision == version.revision
    if not same_feed or snap.stats.get("embedder") != embedder_name:
        log.info("saved snapshot %s does not match the cached feed or model; rebuilding", path)
        return None
    snap.source = "saved"
    return snap
