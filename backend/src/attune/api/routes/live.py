from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse

from attune.api import deps
from attune.api import schemas as s
from attune.content import ATTRIBUTION, GUIDE_SECTIONS
from attune.domain.formats import FORMAT_INFO, Format
from attune.engine import Engine

router = APIRouter(prefix="/v1", tags=["live & guide"])

HEARTBEAT_S = 15.0


@router.get("/updates", response_model=s.UpdatesOut, summary="Programme changes since a revision")
def updates(engine: Annotated[Engine, Depends(deps.engine)], since: Annotated[int | None, Query(ge=0)] = None) -> s.UpdatesOut:
    events = [
        {"from_revision": e.from_revision, "to_revision": e.to_revision, "generated_at": e.generated_at,
         "changes": [{"uid": c.uid, "kind": c.kind.value, "title": c.title, "message": c.message} for c in e.changes]}
        for e in engine.status.history
        if since is None or (e.to_revision is not None and e.to_revision > since)
    ]
    snap = engine.snapshot
    return s.UpdatesOut(revision=snap.revision if snap else None, events=events)


@router.get("/updates/stream", summary="Live programme changes (Server-Sent Events)")
async def stream(request: Request, engine: Annotated[Engine, Depends(deps.engine)]) -> StreamingResponse:
    """Emits `hello` on connect, `revision` whenever the programme changes, and a comment heartbeat
    every 15 s so proxies keep the connection open. Clients reconnect automatically (EventSource)."""
    queue = engine.hub.subscribe()

    async def events() -> AsyncIterator[str]:
        try:
            snap = engine.snapshot
            yield "retry: 10000\n"
            yield f"event: hello\ndata: {json.dumps({'revision': snap.revision if snap else None})}\n\n"
            while not await request.is_disconnected():
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=HEARTBEAT_S)
                except TimeoutError:
                    yield ": heartbeat\n\n"
                    continue
                yield f"event: {event.get('type', 'message')}\ndata: {json.dumps(event, ensure_ascii=False)}\n\n"
        finally:
            engine.hub.unsubscribe(queue)

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.get("/guide", response_model=s.GuideOut, summary="First-timer guide and session formats, in plain language")
def guide(engine: Annotated[Engine, Depends(deps.engine)]) -> s.GuideOut:
    snap = engine.snapshot
    present_formats = (
        {u.format for u in snap.programme.units.values()} | {i.format for i in snap.programme.items.values()}
        if snap else set(Format)
    )
    return s.GuideOut(
        formats=[
            s.FormatGuide(format=f, label=info.label, what=info.what, tip=info.tip,
                          energy_per_90min=info.base_energy, social=info.social, standing=info.standing)
            for f, info in FORMAT_INFO.items() if f in present_formats and f is not Format.OTHER
        ],
        sections=[s.GuideSection(**sec) for sec in GUIDE_SECTIONS],
        accessibility_url=snap.programme.conference.accessibility_url if snap else None,
        attribution=ATTRIBUTION,
    )
