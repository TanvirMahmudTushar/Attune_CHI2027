import numpy as np

from attune.intelligence import recommend as rec
from attune.intelligence.topics import display_term


def _ids(snap, rows):
    return [int(snap.item_ids[r]) for r in rows]


def test_search_finds_authors_without_accents(snap):
    hits = snap.item_index.search("muller", None, None)
    found = {int(snap.item_ids[h.index]) for h in hits}
    assert {1, 8, 13} <= found  # all of Zoë Müller's papers


def test_search_prefix_while_typing(snap):
    hits = snap.item_index.search("accessib", None, None, limit=5)
    titles = [snap.programme.items[int(snap.item_ids[h.index])].title for h in hits]
    assert any("Accessib" in t for t in titles)


def test_search_cjk_substring(snap):
    hits = snap.item_index.search("子供", None, None)
    assert int(snap.item_ids[hits[0].index]) == 15


def test_semantic_search_ranks_meaning(snap):
    q = snap.embed_text("helping blind people use phones")
    hits = snap.item_index.search("helping blind people use phones", q, snap.vectors, limit=3)
    top = snap.programme.items[int(snap.item_ids[hits[0].index])]
    assert "accessib" in (top.title + top.abstract).lower()


def test_recommendations_follow_interest(snap):
    profile, ignored = snap.build_profile([1], [], None, [])
    assert ignored == []
    rows, _ = rec.recommend(snap.vectors, profile, snap.item_mask(exclude={1}), limit=3, diversity=0.0)
    top = _ids(snap, rows)
    assert top[0] in {2, 9, 13}  # other accessibility work


def test_multiple_interests_stay_distinct(snap):
    profile, _ = snap.build_profile([1, 3], [], None, [])  # accessibility + VR
    rows, _ = rec.recommend(snap.vectors, profile, snap.item_mask(exclude={1, 3}), limit=4, diversity=0.3)
    topics = {"acc" if i in {2, 9, 13} else "vr" if i in {4, 10, 17} else "other" for i in _ids(snap, rows)}
    assert {"acc", "vr"} <= topics


def test_negative_feedback_pushes_down(snap):
    base, _ = snap.build_profile([5], [], None, [])
    neg, _ = snap.build_profile([5], [], None, [6])
    b = rec.score(snap.vectors, base).scores[snap.row_of[6]]
    n = rec.score(snap.vectors, neg).scores[snap.row_of[6]]
    assert n < b


def test_mmr_diversity_spreads_results(snap):
    profile, _ = snap.build_profile([1], [], None, [])
    mask = snap.item_mask(exclude={1})
    tight, _ = rec.recommend(snap.vectors, profile, mask, limit=5, diversity=0.0)
    wide, _ = rec.recommend(snap.vectors, profile, mask, limit=5, diversity=0.9)

    def spread(rows):
        v = snap.vectors[rows]
        sims = v @ v.T
        return float(sims[np.triu_indices(len(rows), 1)].mean())

    assert spread(wide) <= spread(tight)


def test_wildcard_leaves_your_topic(snap):
    profile, _ = snap.build_profile([1, 2], [], None, [])
    seed_topics = {int(snap.item_topic[snap.row_of[i]]) for i in (1, 2)}
    idx, pair = rec.wildcard(snap.vectors, profile, snap.item_topic, snap.item_mask(exclude={1, 2}), exclude_topics=seed_topics)
    assert idx is not None and pair is not None
    assert int(snap.item_topic[idx]) not in seed_topics


def test_free_text_profile_is_not_retained(snap):
    profile, _ = snap.build_profile([], [], "children learning to code in school", [])
    rows, _ = rec.recommend(snap.vectors, profile, snap.item_mask(), limit=2, diversity=0)
    assert set(_ids(snap, rows)) & {12, 14, 15}
    assert profile.seeds[0].label == "what you wrote"


def test_explanations_are_plain_sentences(snap):
    seed = rec.Seed(rec.SeedKind.ITEM, 1, "Accessible Navigation for Screen Reader Users", ("screen reader", "blind"))
    text = rec.explain(("screen reader", "mobile apps"), seed, "Accessibility")
    assert text == "Close to “Accessible Navigation for Screen Reader Users” (shared themes: screen reader)."


def test_topics_cover_all_items(snap):
    covered = sorted(i for t in snap.topics for i in t.item_ids)
    assert covered == sorted(snap.programme.items)
    assert all(t.label for t in snap.topics)


def test_display_term_acronyms():
    assert display_term("llms for older adults") == "LLMs for older adults"
    assert display_term("vr presence") == "VR presence"
