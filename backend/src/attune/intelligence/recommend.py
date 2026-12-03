"""Interest modelling, diversified recommendation, wildcards and explanations.

Principles (see initial_plan.md §5, §8):
* Multiple interests stay distinct: score = blend of *max* and mean similarity to seeds, so someone
  into "accessibility" and "music" gets both, not a muddy average of the two.
* Diversity over raw accuracy: Maximal Marginal Relevance (Carbonell & Goldstein, 1998).
* Every suggestion explains itself in one plain sentence, built from what it shares with a seed.
* Negative feedback ("less like this") pushes similar items down.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

import numpy as np

from attune.feed.text import fold


class SeedKind(StrEnum):
    ITEM = "item"
    TOPIC = "topic"
    TEXT = "text"


@dataclass(frozen=True, slots=True)
class Seed:
    kind: SeedKind
    ref: int | None  # item id / topic id; None for free text
    label: str  # human-readable, used in explanations
    terms: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Profile:
    seeds: tuple[Seed, ...]
    positives: np.ndarray  # (m, d)
    negatives: np.ndarray  # (k, d), may be empty

    @property
    def empty(self) -> bool:
        return self.positives.shape[0] == 0


@dataclass(frozen=True, slots=True)
class Scored:
    scores: np.ndarray  # (n,) relevance in roughly [-1, 1]
    nearest_seed: np.ndarray  # (n,) index into profile.seeds, -1 when profile empty


def score(vectors: np.ndarray, profile: Profile) -> Scored:
    n = vectors.shape[0]
    if profile.empty:
        return Scored(np.zeros(n, dtype=np.float32), np.full(n, -1, dtype=np.int32))
    sims = vectors @ profile.positives.T  # (n, m)
    best = sims.max(axis=1)
    s = 0.75 * best + 0.25 * sims.mean(axis=1)
    if profile.negatives.shape[0]:
        neg = (vectors @ profile.negatives.T).max(axis=1)
        s = s - 0.6 * np.clip(neg - 0.2, 0, None)  # only penalise clearly similar items
    return Scored(s.astype(np.float32), sims.argmax(axis=1).astype(np.int32))


def mmr(candidates: np.ndarray, relevance: np.ndarray, vectors: np.ndarray, *, limit: int, diversity: float) -> list[int]:
    """Greedy Maximal Marginal Relevance. ``diversity`` 0 = pure relevance, 1 = maximal spread."""
    lam = float(np.clip(1.0 - diversity, 0.0, 1.0))
    cand = list(map(int, candidates))
    if not cand:
        return []
    rel = relevance[cand].astype(np.float64)
    if rel.max() > rel.min():  # scale relevance to [0, 1] so λ is meaningful
        rel = (rel - rel.min()) / (rel.max() - rel.min())
    cvecs = vectors[cand]
    chosen: list[int] = []
    max_sim = np.full(len(cand), -np.inf)
    available = np.ones(len(cand), dtype=bool)
    for _ in range(min(limit, len(cand))):
        redundancy = np.where(np.isfinite(max_sim), max_sim, 0.0)
        objective = np.where(available, lam * rel - (1 - lam) * redundancy, -np.inf)
        pick = int(np.argmax(objective))
        chosen.append(cand[pick])
        available[pick] = False
        max_sim = np.maximum(max_sim, cvecs @ cvecs[pick])
    return chosen


def recommend(
    vectors: np.ndarray, profile: Profile, mask: np.ndarray, *, limit: int, diversity: float, pool: int = 300
) -> tuple[list[int], Scored]:
    scored = score(vectors, profile)
    s = np.where(mask, scored.scores, -np.inf)
    order = np.argsort(-s)[:pool]
    order = order[np.isfinite(s[order])]
    return mmr(order, scored.scores, vectors, limit=limit, diversity=diversity), scored


def wildcard(
    vectors: np.ndarray,
    profile: Profile,
    item_topic: np.ndarray,
    mask: np.ndarray,
    *,
    exclude_topics: set[int],
    skip: int = 0,
) -> tuple[int | None, tuple[int, int] | None]:
    """A talk *adjacent to* but *outside* your interests.

    Candidates come from topics none of your seeds belong to, with relevance in a middle band (not
    random, not more-of-the-same). Among those we prefer "bridges": items moderately close to *two*
    different seeds. ``skip`` gives the next-best alternative ("show me another").
    Returns (item index, (seed_a, seed_b)) — seed_b may equal seed_a with a single seed.
    """
    if profile.empty:
        return None, None
    sims = vectors @ profile.positives.T  # (n, m)
    best = sims.max(axis=1)
    eligible = mask & ~np.isin(item_topic, list(exclude_topics))
    if not eligible.any():
        eligible = mask.copy()
    pool = best[eligible]
    if pool.size == 0:
        return None, None
    lo, hi = np.quantile(pool, 0.55), np.quantile(pool, 0.92)
    band = eligible & (best >= lo) & (best <= hi)
    if not band.any():
        band = eligible
    if sims.shape[1] >= 2:
        top2 = np.sort(sims, axis=1)[:, -2:]
        bridge = top2[:, 0]  # second-best seed similarity: high = connects two interests
    else:
        bridge = best
    objective = np.where(band, 0.6 * bridge + 0.4 * best, -np.inf)
    order = np.argsort(-objective)
    order = order[np.isfinite(objective[order])]
    if order.size == 0:
        return None, None
    idx = int(order[min(skip, order.size - 1)])
    ranked = np.argsort(-sims[idx])
    a = int(ranked[0])
    b = int(ranked[1]) if ranked.size > 1 else a
    return idx, (a, b)


# --- explanations --------------------------------------------------------------------------------
def _shared_terms(item_terms: tuple[str, ...], seed: Seed) -> list[str]:
    if seed.kind is SeedKind.TEXT:
        text = fold(" ".join(seed.terms))
        return [t for t in item_terms if fold(t) in text][:2]
    seed_set = {fold(t) for t in seed.terms}
    seed_words = {w for t in seed_set for w in t.split()}
    exact = [t for t in item_terms if fold(t) in seed_set]
    partial = [t for t in item_terms if t not in exact and any(w in seed_words for w in fold(t).split())]
    return (exact + partial)[:2]


def _quote(title: str, limit: int = 70) -> str:
    return f"“{title if len(title) <= limit else title[: limit - 1].rstrip() + '…'}”"


def explain(item_terms: tuple[str, ...], seed: Seed | None, topic_label: str | None) -> str:
    if seed is None:
        return f"A widely relevant session about {topic_label.lower()}." if topic_label else "A widely relevant session."
    shared = _shared_terms(item_terms, seed)
    # "(shared themes: ...)" stays grammatical whatever the phrase is ("blind", "screen readers").
    themes = f" (shared themes: {', '.join(shared)})" if shared else ""
    if seed.kind is SeedKind.ITEM:
        return f"Close to {_quote(seed.label)}{themes}."
    if seed.kind is SeedKind.TOPIC:
        return f"Matches your interest in {seed.label}{themes}."
    if shared:
        return f"Close to what you wrote{themes}."
    return f"Close to what you wrote, in the area of {topic_label}." if topic_label else "Close to what you wrote."


def explain_wildcard(topic_label: str | None, seed_a: Seed, seed_b: Seed) -> str:
    where = f"from {topic_label}" if topic_label else "from outside your usual topics"
    if seed_a == seed_b or seed_b.kind is SeedKind.TEXT:
        return f"Something different, {where}, that still connects to {_label(seed_a)}."
    return f"Something different, {where}. It links {_label(seed_a)} and {_label(seed_b)}."


def _label(seed: Seed) -> str:
    if seed.kind is SeedKind.ITEM:
        return _quote(seed.label, 50)
    if seed.kind is SeedKind.TOPIC:
        return f"your interest in {seed.label}"
    return "what you wrote"
