from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from attune import services
from attune.api import deps, present
from attune.api import schemas as s
from attune.domain.formats import Format
from attune.snapshot import Snapshot

router = APIRouter(prefix="/v1", tags=["discover"])


@router.get("/topics", response_model=list[s.TopicOut], summary="Topics discovered from all abstracts")
def topics(snap: Annotated[Snapshot, Depends(deps.snapshot)], examples: Annotated[int, Query(ge=0, le=10)] = 3) -> list[s.TopicOut]:
    p = snap.programme
    return [
        s.TopicOut(id=t.id, label=t.label, terms=list(t.terms), size=len(t.item_ids),
                   examples=[present.item(snap, p.items[i]) for i in t.item_ids[:examples]])
        for t in sorted(snap.topics, key=lambda t: -len(t.item_ids))
    ]


@router.get("/topics/{topic_id}", response_model=s.TopicOut, summary="One topic and its items")
def topic(topic_id: int, snap: Annotated[Snapshot, Depends(deps.snapshot)], limit: Annotated[int, Query(ge=1, le=200)] = 50) -> s.TopicOut:
    if not 0 <= topic_id < len(snap.topics):
        raise HTTPException(404, f"No topic {topic_id}.")
    t = snap.topics[topic_id]
    return s.TopicOut(id=t.id, label=t.label, terms=list(t.terms), size=len(t.item_ids),
                      examples=[present.item(snap, snap.programme.items[i]) for i in t.item_ids[:limit]])


@router.get("/search", response_model=s.SearchOut, summary="Hybrid keyword + semantic search (works while typing)")
def search(
    snap: Annotated[Snapshot, Depends(deps.snapshot)],
    q: Annotated[str, Query(min_length=1, max_length=200)],
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    format: Annotated[list[Format] | None, Query()] = None,
    day: Annotated[str | None, Query(pattern=s.DATE)] = None,
) -> s.SearchOut:
    mask = snap.item_mask(formats=set(format) if format else None, days={day} if day else None, scheduled_only=False)
    qvec = snap.embed_text(q, kind="search") if len(q.strip()) >= 3 else None
    hits = snap.item_index.search(q, qvec, snap.vectors, mask=mask, limit=limit)
    items = [present.item(snap, snap.programme.items[int(snap.item_ids[h.index])]) for h in hits]
    lex = snap.unit_index.lexical_scores(q)
    order = [int(i) for i in lex.argsort()[::-1][:8] if lex[i] > 0]
    sessions = []
    for i in order:
        u = snap.programme.units[snap.unit_uids[i]]
        if (not day or u.day == day) and (not format or u.format in format):
            sessions.append(present.unit(snap, u))
    return s.SearchOut(query=q, items=items, sessions=sessions[:5])


@router.post("/recommendations", response_model=s.RecommendOut, summary="Diversified, explained recommendations")
def recommendations(body: s.RecommendIn, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.RecommendOut:
    return services.recommendations(snap, body)


@router.post("/wildcard", response_model=s.WildcardOut, summary="One talk outside your bubble, with the reason")
def wildcard(body: s.WildcardIn, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.WildcardOut:
    r = services.wildcard(snap, body.interests, day=body.day, exclude=set(body.exclude_item_ids), skip=body.skip)
    return s.WildcardOut(item=r.item if r else None, why=r.why if r else None)


@router.post("/people", response_model=list[s.PersonOut], summary="Authors presenting near your interests")
def people(body: s.PeopleIn, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> list[s.PersonOut]:
    return services.people_near(snap, body)
