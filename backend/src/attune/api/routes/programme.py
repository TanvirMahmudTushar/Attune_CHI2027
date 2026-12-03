from __future__ import annotations

from typing import Annotated

import numpy as np
import orjson
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from attune.api import deps, present
from attune.api import schemas as s
from attune.clock import Clock
from attune.content import ATTRIBUTION
from attune.domain.formats import Format
from attune.domain.models import Status
from attune.intelligence import recommend as rec
from attune.snapshot import Snapshot

router = APIRouter(prefix="/v1", tags=["programme"])


def _etag(snap: Snapshot, kind: str) -> str:
    return f'W/"{kind}-{snap.version.edition}-{snap.revision}-{snap.built_at_ms}"'


def _not_modified(request: Request, etag: str) -> bool:
    return etag in [t.strip() for t in request.headers.get("if-none-match", "").split(",")]


@router.get("/schedule", response_model=list[s.UnitOut], summary="Sessions and events, filterable")
def schedule(
    snap: Annotated[Snapshot, Depends(deps.snapshot)],
    day: Annotated[str | None, Query(pattern=s.DATE)] = None,
    format: Annotated[list[Format] | None, Query()] = None,
    floor_id: int | None = None,
    include_cancelled: bool = True,
) -> list[s.UnitOut]:
    p = snap.programme
    units = sorted(p.units.values(), key=lambda u: (u.start_ms, u.title))
    out = []
    for u in units:
        if (day and u.day != day) or (format and u.format not in format) \
                or (not include_cancelled and u.status is Status.CANCELLED):
            continue
        if floor_id is not None and (u.room_id is None or p.rooms[u.room_id].floor_id != floor_id):
            continue
        out.append(present.unit(snap, u))
    return out


@router.get("/units/{uid}", response_model=s.UnitDetail, summary="A session or event with its talks")
def unit_detail(uid: str, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.UnitDetail:
    u = snap.programme.units.get(uid)
    if u is None:
        raise HTTPException(404, f"No session or event with id {uid!r}.")
    return present.unit_detail(snap, u)


@router.get("/items/{item_id}", response_model=s.ItemDetail, summary="A paper, poster, demo or other contribution")
def item_detail(item_id: int, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.ItemDetail:
    it = snap.programme.items.get(item_id)
    if it is None:
        raise HTTPException(404, f"No item with id {item_id}.")
    return present.item_detail(snap, it)


@router.get("/items/{item_id}/similar", response_model=list[s.Recommendation], summary="More like this")
def similar(
    item_id: int,
    snap: Annotated[Snapshot, Depends(deps.snapshot)],
    limit: Annotated[int, Query(ge=1, le=30)] = 8,
    diversity: Annotated[float, Query(ge=0, le=1)] = 0.2,
) -> list[s.Recommendation]:
    if item_id not in snap.row_of:
        raise HTTPException(404, f"No item with id {item_id}.")
    profile, _ = snap.build_profile([item_id], [], None, [])
    mask = snap.item_mask(exclude={item_id})
    rows, scored = rec.recommend(snap.vectors, profile, mask, limit=limit, diversity=diversity)
    return [
        s.Recommendation(
            item=present.item(snap, snap.programme.items[int(snap.item_ids[r])]),
            score=round(float(scored.scores[r]), 4),
            why=rec.explain(snap.item_terms[r], profile.seeds[0], None),
        )
        for r in rows
    ]


@router.get("/now", response_model=s.NowOut, summary="What is happening now and next (conference time)")
def now(
    snap: Annotated[Snapshot, Depends(deps.snapshot)],
    clock: Annotated[Clock, Depends(deps.clock)],
    at: Annotated[str | None, Query(description="ISO time to use instead of now (demos)")] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
) -> s.NowOut:
    from datetime import datetime

    t = int(datetime.fromisoformat(at).timestamp() * 1000) if at else clock.now_ms()
    units = [u for u in snap.programme.units.values() if u.attendable]
    current = sorted((u for u in units if u.start_ms <= t < u.end_ms), key=lambda u: u.end_ms)
    upcoming = sorted((u for u in units if u.start_ms > t), key=lambda u: u.start_ms)
    if upcoming:  # everything that starts in the next slot, not just the single earliest
        horizon = upcoming[0].start_ms + 30 * 60_000
        upcoming = [u for u in upcoming if u.start_ms <= horizon]
    nxt = next((w for w in snap.programme.rest_windows if w.end_ms > t), None)
    brk = s.TimelineEntry(kind="rest", start=snap.iso(nxt.start_ms), end=snap.iso(nxt.end_ms), start_ms=nxt.start_ms,
                          end_ms=nxt.end_ms, minutes=(nxt.end_ms - nxt.start_ms) // 60_000,
                          label="Lunch" if nxt.kind == "lunch" else "Coffee break") if nxt else None
    return s.NowOut(now=snap.iso(t), happening_now=[present.unit(snap, u) for u in current[:limit]],
                    up_next=[present.unit(snap, u) for u in upcoming[:limit]], next_break=brk)


@router.get("/programme", summary="Whole programme bundle for offline-first clients (ETag-cached)")
def bundle(request: Request, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> Response:
    etag = _etag(snap, "programme")
    if _not_modified(request, etag):
        return Response(status_code=304, headers={"ETag": etag})
    cache = request.app.state.bundle_cache
    if cache.get("etag") != etag:
        p = snap.programme
        payload = {
            "edition": snap.version.edition, "revision": snap.revision, "attribution": ATTRIBUTION,
            "conference": {"name": p.conference.name, "timezone": p.conference.timezone,
                           "days": list(p.days), "accessibility_url": p.conference.accessibility_url},
            "topics": [{"id": t.id, "label": t.label, "terms": list(t.terms)} for t in snap.topics],
            "units": [present.unit(snap, u).model_dump(mode="json") for u in sorted(p.units.values(), key=lambda u: u.start_ms)],
            "items": [
                {**present.item(snap, it).model_dump(mode="json"), "abstract": it.abstract}
                for it in p.items.values()
            ],
        }
        cache.update(etag=etag, body=orjson.dumps(payload))
    return Response(cache["body"], media_type="application/json",
                    headers={"ETag": etag, "Cache-Control": "public, max-age=60, stale-while-revalidate=600"})


@router.get(
    "/vectors",
    summary="int8-quantised item embeddings for on-device recommendations",
    response_class=Response,
    responses={200: {"content": {"application/octet-stream": {}}}},
)
def vectors(request: Request, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> Response:
    """Row-major int8 matrix (count × dim); value = round(v × 127). Row order = ``X-Attune-Item-Ids``
    is too long for a header, so fetch ``/v1/vectors/index`` for the id order."""
    etag = _etag(snap, "vectors")
    if _not_modified(request, etag):
        return Response(status_code=304, headers={"ETag": etag})
    q = np.clip(np.round(snap.vectors * 127), -127, 127).astype(np.int8)
    return Response(q.tobytes(), media_type="application/octet-stream", headers={
        "ETag": etag, "X-Attune-Count": str(q.shape[0]), "X-Attune-Dim": str(q.shape[1]),
        "X-Attune-Model": snap.embedder.name, "Cache-Control": "public, max-age=60",
    })


@router.get("/vectors/index", summary="Item id for each row of /v1/vectors")
def vectors_index(snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> dict[str, object]:
    return {"model": snap.embedder.name, "dim": int(snap.vectors.shape[1]), "scale": 127,
            "item_ids": snap.item_ids.tolist(), "revision": snap.revision,
            # On-device queries must subtract this and re-normalise to match the item vectors.
            "center": [round(float(x), 6) for x in snap.center]}
