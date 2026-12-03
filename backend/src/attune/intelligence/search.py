"""Hybrid search: field-weighted BM25 + dense vectors, fused with Reciprocal Rank Fusion.

* BM25 handles exact things people type: author names, acronyms, title words.
* Dense vectors handle meaning ("helping blind people cook" ≈ "non-visual kitchen assistance").
* RRF (Cormack et al., 2009) merges both rankings without score calibration.
* The last query token is prefix-expanded so search works while typing ("parti" → participatory).
"""

from __future__ import annotations

import bisect
import re
from dataclasses import dataclass

import numpy as np
from scipy import sparse

from attune.feed.text import fold

_TOKEN = re.compile(r"\w+", re.UNICODE)
_CJK = re.compile(r"[぀-ヿ㐀-鿿가-힯]")


def tokenize(text: str) -> list[str]:
    tokens: list[str] = []
    for tok in _TOKEN.findall(fold(text)):
        if _CJK.search(tok) and len(tok) > 1:
            # CJK has no spaces: index character bigrams so substrings are searchable.
            tokens.extend(tok[i : i + 2] for i in range(len(tok) - 1))
        elif len(tok) > 1 or tok.isdigit():
            tokens.append(tok)
    return tokens


@dataclass(frozen=True, slots=True)
class SearchHit:
    index: int
    score: float
    lexical_rank: int | None
    semantic_rank: int | None


class HybridIndex:
    def __init__(self, fields: list[dict[str, str]], weights: dict[str, float], *, k1: float = 1.2, b: float = 0.75) -> None:
        self._n = len(fields)
        vocab: dict[str, int] = {}
        rows, cols, vals = [], [], []
        for doc_idx, doc in enumerate(fields):
            counts: dict[int, float] = {}
            for field_name, text in doc.items():
                w = weights.get(field_name, 1.0)
                for tok in tokenize(text):
                    j = vocab.setdefault(tok, len(vocab))
                    counts[j] = counts.get(j, 0.0) + w
            for j, c in counts.items():
                rows.append(doc_idx)
                cols.append(j)
                vals.append(c)
        tf = sparse.csr_matrix((vals, (rows, cols)), shape=(self._n, max(len(vocab), 1)), dtype=np.float32)
        doc_len = np.asarray(tf.sum(axis=1)).ravel()
        avg_len = float(doc_len.mean()) if self._n else 1.0
        df = np.bincount(tf.indices, minlength=tf.shape[1])
        idf = np.log(1 + (self._n - df + 0.5) / (df + 0.5)).astype(np.float32)
        # Precompute BM25 term weights so a query is just a column sum.
        tf = tf.tocoo()
        denom = tf.data + k1 * (1 - b + b * doc_len[tf.row] / max(avg_len, 1e-9))
        data = idf[tf.col] * tf.data * (k1 + 1) / denom
        self._bm25 = sparse.csc_matrix((data, (tf.row, tf.col)), shape=tf.shape, dtype=np.float32)
        self._vocab = vocab
        self._sorted_terms = sorted(vocab)

    def _expand(self, token: str, limit: int = 12) -> list[str]:
        if len(token) < 3:
            return [token] if token in self._vocab else []
        lo = bisect.bisect_left(self._sorted_terms, token)
        out = []
        for term in self._sorted_terms[lo : lo + 200]:
            if not term.startswith(token):
                break
            out.append(term)
        if token in self._vocab and token not in out:
            out.insert(0, token)
        return out[:limit]

    def lexical_scores(self, query: str, *, prefix: bool = True) -> np.ndarray:
        tokens = tokenize(query)
        scores = np.zeros(self._n, dtype=np.float32)
        for pos, tok in enumerate(tokens):
            candidates = self._expand(tok) if (prefix and pos == len(tokens) - 1) else [tok]
            cols = [self._vocab[t] for t in candidates if t in self._vocab]
            if cols:
                # Best-matching expansion per token, so one prefix can't flood the score.
                scores += self._bm25[:, cols].max(axis=1).toarray().ravel()
        return scores

    def search(
        self,
        query: str,
        query_vector: np.ndarray | None,
        vectors: np.ndarray | None,
        mask: np.ndarray | None = None,
        limit: int = 20,
        pool: int = 200,
        rrf_k: int = 60,
    ) -> list[SearchHit]:
        lex = self.lexical_scores(query)
        if mask is not None:
            lex = np.where(mask, lex, 0.0)
        lex_order = [int(i) for i in np.argsort(-lex)[:pool] if lex[i] > 0]
        sem_order: list[int] = []
        if query_vector is not None and vectors is not None and len(tokenize(query)) >= 1:
            sem = vectors @ query_vector
            if mask is not None:
                sem = np.where(mask, sem, -np.inf)
            sem_order = [int(i) for i in np.argsort(-sem)[:pool] if np.isfinite(sem[i])]
        # Short queries are usually names or exact terms: trust lexical more.
        n_tokens = len(tokenize(query))
        w_lex, w_sem = (1.0, 0.5) if n_tokens <= 2 else (1.0, 1.0)
        fused: dict[int, float] = {}
        lex_rank = {i: r for r, i in enumerate(lex_order)}
        sem_rank = {i: r for r, i in enumerate(sem_order)}
        for i, r in lex_rank.items():
            fused[i] = fused.get(i, 0.0) + w_lex / (rrf_k + r + 1)
        for i, r in sem_rank.items():
            fused[i] = fused.get(i, 0.0) + w_sem / (rrf_k + r + 1)
        best = sorted(fused.items(), key=lambda kv: -kv[1])[:limit]
        return [SearchHit(i, s, lex_rank.get(i), sem_rank.get(i)) for i, s in best]
