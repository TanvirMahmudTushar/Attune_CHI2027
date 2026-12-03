"""Keyphrases and topics, derived from abstracts (the feed's keywords/tags fields are empty).

* Per-item keyphrases: TF-IDF over uni/bi-grams with an HCI-aware stop list. Used for
  explanations ("both about older adults and voice assistants").
* Topics: k-means on embedding vectors, labelled with class-based TF-IDF (c-TF-IDF) so labels name
  what is *distinctive* about each cluster rather than what is common to all of CHI.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass

import numpy as np
from sklearn.cluster import KMeans
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, CountVectorizer, TfidfVectorizer

# Words that appear in nearly every CHI abstract and carry no topical signal.
HCI_STOP_WORDS = frozenset(ENGLISH_STOP_WORDS | {
    "paper", "papers", "study", "studies", "studied", "research", "researchers", "work", "works", "findings",
    # Programme-format words (meet-up descriptions cluster together otherwise) and hyphenated
    # forms that the tokenizer keeps whole.
    "meet-up", "meet-ups", "meetup", "meetups", "session", "sessions", "human-computer", "hci-related",
    "results", "result", "approach", "approaches", "propose", "proposed", "present", "presents",
    "explore", "explores", "explored", "exploring", "investigate", "investigates", "investigated",
    "understand", "understanding", "using", "use", "used", "uses", "based", "new", "novel", "show",
    "shows", "showed", "find", "found", "provide", "provides", "insights", "implications", "design",
    "designs", "designed", "designing", "user", "users", "participants", "participant", "people",
    "hci", "chi", "human", "computer", "interaction", "interactions", "interactive", "system",
    "systems", "conducted", "conduct", "semi", "structured", "interviews", "interview", "survey",
    "qualitative", "quantitative", "methods", "method", "data", "analysis", "future", "potential",
    "highlight", "highlights", "suggest", "suggests", "contribute", "contributes", "contribution",
    "contributions", "discuss", "discusses", "different", "various", "including", "et", "al", "n",
    "workshop", "aims", "aim", "help", "support", "supports", "supporting", "make", "making", "way",
    "ways", "experience", "experiences", "case", "towards", "toward", "related", "focus", "examine",
    "examines", "examined", "identify", "identified", "key", "address", "addressing", "challenges",
    "challenge", "opportunities", "important", "particularly", "specifically", "significantly",
    "significant", "compared", "level", "effects", "effect", "model", "models", "tool", "tools",
    "technology", "technologies", "framework", "evaluate", "evaluation", "evaluated", "task", "tasks",
    "lab", "field", "deployment", "prototype", "prototypes", "practice", "practices", "context",
    "contexts", "community", "communities", "within", "across", "through", "also", "however",
    "vs", "us", "eg", "ie", "ii", "iii", "iv", "st", "nd", "rd", "th", "pp", "co", "re",
})


ACRONYMS = {
    "ai": "AI", "llm": "LLM", "llms": "LLMs", "genai": "GenAI", "vr": "VR", "ar": "AR", "xr": "XR",
    "mr": "MR", "blv": "BLV", "hci": "HCI", "ui": "UI", "ux": "UX", "iot": "IoT", "nlp": "NLP",
    "adhd": "ADHD", "asl": "ASL", "bci": "BCI", "eeg": "EEG", "dhh": "DHH", "lgbtq": "LGBTQ",
    "hri": "HRI", "gui": "GUI", "api": "API", "ml": "ML", "covid": "COVID", "3d": "3D", "2d": "2D",
    "xai": "XAI", "fdm": "FDM", "emg": "EMG", "ecg": "ECG", "hmd": "HMD", "hmds": "HMDs",
}
# Canonicalise frequent multi-word names before counting, so they behave as one term.
_PHRASES = (
    (re.compile(r"\blarge language models?\b", re.I), "llms"),
    (re.compile(r"\bartificial intelligence\b", re.I), "ai"),
    (re.compile(r"\bgenerative ai\b", re.I), "genai"),
    (re.compile(r"\bvirtual reality\b", re.I), "vr"),
    (re.compile(r"\baugmented reality\b", re.I), "ar"),
    (re.compile(r"\bmixed reality\b", re.I), "mr"),
    (re.compile(r"\bblind (?:and|or) low[- ]vision\b", re.I), "blv"),
)


def canonical(text: str) -> str:
    for pattern, repl in _PHRASES:
        text = pattern.sub(repl, text)
    return text


def display_term(term: str) -> str:
    """'llms for older adults' → 'LLMs for older adults'; first letter capitalised for labels."""
    words = [ACRONYMS.get(w, w) for w in term.split()]
    out = " ".join(words)
    return out[0].upper() + out[1:] if out and out[0].islower() else out


def _stem(word: str) -> str:
    w = word.lower()
    if w.endswith("s") and not w.endswith("ss"):
        w = w[:-1]  # games → game, llms → llm
    for suffix in ("ation", "itie", "ity", "ing", "ic"):
        if w.endswith(suffix) and len(w) - len(suffix) >= 3:
            w = w[: -len(suffix)]
            break
    return w[:6]


def _words(term: str) -> list[str]:
    return [w for w in re.split(r"[\s\-]+", term) if w]


def _redundant(term: str, chosen: list[str]) -> bool:
    stems = {_stem(w) for w in _words(term)}
    return any(stems & {_stem(w) for w in _words(c)} for c in chosen)


def _vectorizer_kwargs(n_docs: int) -> dict:
    return dict(
        ngram_range=(1, 2), stop_words=list(HCI_STOP_WORDS), strip_accents="unicode",
        token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z0-9\-]{1,}\b",  # keep 2-letter acronyms: AI, VR, AR
        min_df=1 if n_docs < 50 else 2, max_df=0.35 if n_docs >= 50 else 1.0,
    )


def keyphrases(docs: list[str], k: int = 6) -> list[tuple[str, ...]]:
    """Top-k distinctive phrases per document; a unigram is skipped if a chosen bigram contains it."""
    if not docs:
        return []
    vec = TfidfVectorizer(sublinear_tf=True, **_vectorizer_kwargs(len(docs)))
    try:
        x = vec.fit_transform([canonical(d) for d in docs]).tocsr()
    except ValueError:  # empty vocabulary (tiny or empty corpus)
        return [() for _ in docs]
    vocab = vec.get_feature_names_out()
    out: list[tuple[str, ...]] = []
    for i in range(x.shape[0]):
        row = x.getrow(i)
        order = row.indices[np.argsort(-row.data)]
        chosen: list[str] = []
        for idx in order:
            term = vocab[idx]
            if _redundant(term, chosen):
                continue
            chosen.append(" ".join(ACRONYMS.get(w, w) for w in term.split()))
            if len(chosen) == k:
                break
        out.append(tuple(chosen))
    return out


@dataclass(frozen=True, slots=True)
class Topic:
    id: int
    label: str
    terms: tuple[str, ...]
    item_ids: tuple[int, ...]  # ordered by closeness to the topic centre
    centroid: np.ndarray


def discover_topics(item_ids: list[int], docs: list[str], vectors: np.ndarray) -> tuple[list[Topic], np.ndarray]:
    """Cluster items into topics. Returns (topics, topic index per item)."""
    n = len(item_ids)
    if n == 0:
        return [], np.zeros(0, dtype=np.int32)
    k = int(np.clip(round(math.sqrt(n / 2.5)), 2, 36)) if n >= 6 else 1
    if k == 1:
        assignment = np.zeros(n, dtype=np.int32)
        centroids = vectors.mean(axis=0, keepdims=True)
    else:
        km = KMeans(n_clusters=k, n_init=4, random_state=0)
        assignment = km.fit_predict(vectors).astype(np.int32)
        centroids = km.cluster_centers_

    # c-TF-IDF over clusters, restricted to terms *representative* of each cluster.
    terms_per_topic: list[tuple[str, ...]] = [() for _ in range(k)]
    try:
        cv = CountVectorizer(**{**_vectorizer_kwargs(n), "max_df": 1.0})
        x = cv.fit_transform([canonical(d) for d in docs]).tocsr()
        vocab = cv.get_feature_names_out()
        onehot = np.zeros((k, n))
        onehot[assignment, np.arange(n)] = 1.0
        tf = np.asarray((onehot @ x).astype(np.float64))  # term counts per cluster
        df = np.asarray(onehot @ (x > 0).astype(np.float64))  # documents per cluster using the term
        sizes = onehot.sum(axis=1, keepdims=True)
        avg_words = tf.sum() / max(k, 1)
        idf = np.log(1 + avg_words / np.maximum(tf.sum(axis=0), 1))
        ctfidf = (tf / np.maximum(tf.sum(axis=1, keepdims=True), 1)) * idf
        # Phrases are rarer than their words but name a topic far better ("older adults" > "older").
        is_phrase = np.array([" " in v and len(set(v.split())) > 1 for v in vocab])
        ctfidf = ctfidf * np.where(is_phrase, 1.8, 1.0)
        # Terms common to many clusters ("AI" at CHI 2026) distinguish none of them: mild penalty.
        coverage = (df / np.maximum(sizes, 1) >= 0.08).sum(axis=0)
        ctfidf = ctfidf * np.sqrt(np.log1p(k / np.maximum(coverage, 1)))
        # A label term must appear in a fair share of the cluster's abstracts (no one-paper jargon).
        min_docs = np.maximum(3, np.ceil(0.06 * sizes))
        ctfidf = np.where(df >= min_docs, ctfidf, 0.0)
        for t in range(k):
            chosen: list[str] = []
            for idx in np.argsort(-ctfidf[t])[:200]:
                term = vocab[idx]
                if ctfidf[t, idx] <= 0:
                    break
                if len(set(term.split())) < len(term.split()) or _redundant(term, chosen):
                    continue  # "llms llms"; "llm" after "llms"; "older" after "older adults"
                chosen.append(term)
                if len(chosen) == 5:
                    break
            terms_per_topic[t] = tuple(chosen)
    except ValueError:
        pass

    topics: list[Topic] = []
    norm_centroids = centroids / np.maximum(np.linalg.norm(centroids, axis=1, keepdims=True), 1e-9)
    for t in range(k):
        members = np.flatnonzero(assignment == t)
        sims = vectors[members] @ norm_centroids[t]
        ordered = tuple(item_ids[i] for i in members[np.argsort(-sims)])
        terms = terms_per_topic[t]
        label = " · ".join(display_term(term) for term in terms[:3]) or f"Topic {t + 1}"
        cased = tuple(" ".join(ACRONYMS.get(w, w) for w in x.split()) for x in terms)
        topics.append(Topic(t, label, cased, ordered, norm_centroids[t].astype(np.float32)))
    return topics, assignment
