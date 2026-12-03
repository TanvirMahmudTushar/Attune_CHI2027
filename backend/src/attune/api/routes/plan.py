from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response

from attune import services
from attune.api import deps
from attune.api import schemas as s
from attune.clock import Clock
from attune.domain.models import Status
from attune.feed.diff import ChangeKind
from attune.ics import build_calendar
from attune.snapshot import Snapshot

router = APIRouter(prefix="/v1", tags=["plan"])


@router.post("/plan", response_model=s.PlanOut, summary="Build an energy-aware day plan")
def plan(body: s.PlanIn, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.PlanOut:
    """Chooses the sessions that best match your interests **within your energy budget**, accounting
    for crowds, walking between floors, back-to-back strain and recovery in breaks. Every number in
    the response is explained, and every choice has calmer or closer alternatives."""
    if body.day not in snap.programme.days:
        raise HTTPException(422, f"{body.day} is not a conference day. Days: {', '.join(snap.programme.days)}.")
    return services.plan(snap, body)


@router.post("/plan/evaluate", response_model=s.PlanOut, summary="Account for a plan the person edited by hand")
def evaluate(body: s.EvaluateIn, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.PlanOut:
    """Same response as `/plan`, for **exactly** the sessions given: energy for each stop and
    transition, warnings (including overlaps and an exceeded budget), alternatives and free time.
    Nothing is added or removed: the person decides."""
    if body.day not in snap.programme.days:
        raise HTTPException(422, f"{body.day} is not a conference day. Days: {', '.join(snap.programme.days)}.")
    return services.evaluate(snap, body)


@router.post("/plan/check", response_model=s.PlanCheckOut, summary="Has anything in my plan changed?")
def check(body: s.PlanCheckIn, snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> s.PlanCheckOut:
    """Stateless change detection: the client sends what it knows; we compare with the live programme."""
    p = snap.programme
    changes: list[s.ChangeOut] = []
    for stop in body.stops:
        u = p.units.get(stop.uid)
        title = (u.title if u else stop.title) or "A session in your plan"
        if u is None:
            changes.append(s.ChangeOut(uid=stop.uid, kind=ChangeKind.REMOVED, title=title,
                                       message=f"“{title}” is no longer in the programme."))
            continue
        if u.status is Status.CANCELLED:
            changes.append(s.ChangeOut(uid=u.uid, kind=ChangeKind.CANCELLED, title=title,
                                       message=f"“{title}” is cancelled."))
        if (u.start_ms, u.end_ms) != (stop.start_ms, stop.end_ms):
            changes.append(s.ChangeOut(uid=u.uid, kind=ChangeKind.TIME, title=title,
                                       message=f"“{title}” now starts {snap.fmt_time(u.start_ms)}."))
        if stop.room_id is not None and u.room_id != stop.room_id:
            new_room = p.rooms[u.room_id].name if u.room_id in p.rooms else "a room to be confirmed"
            changes.append(s.ChangeOut(uid=u.uid, kind=ChangeKind.ROOM, title=title,
                                       message=f"“{title}” moved to {new_room}."))
    return s.PlanCheckOut(revision=snap.revision, changes=changes)


@router.post("/export/ics", summary="Download sessions as a calendar file (.ics)",
             response_class=Response, responses={200: {"content": {"text/calendar": {}}}})
def export_ics(body: s.IcsIn, snap: Annotated[Snapshot, Depends(deps.snapshot)],
               clock: Annotated[Clock, Depends(deps.clock)]) -> Response:
    units = [snap.programme.units[u] for u in dict.fromkeys(body.uids) if u in snap.programme.units]
    if not units:
        raise HTTPException(404, "None of these sessions exist.")
    units.sort(key=lambda u: u.start_ms)
    ics = build_calendar(units, snap.programme, now_ms=clock.now_ms(), revision=snap.revision or 0)
    return Response(ics, media_type="text/calendar; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="my-chi-plan.ics"'})
