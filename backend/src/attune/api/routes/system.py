from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from attune import __version__
from attune.api import deps, present
from attune.api import schemas as s
from attune.clock import Clock
from attune.content import ATTRIBUTION, PRIVACY_PROMISES
from attune.engine import Engine
from attune.snapshot import Snapshot

router = APIRouter(tags=["system"])


@router.get("/health", summary="Liveness probe")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready", summary="Readiness probe: 200 once a programme snapshot is loaded")
def ready(engine: Annotated[Engine, Depends(deps.engine)]) -> JSONResponse:
    st = engine.status
    body = {"state": st.state, "revision": engine.snapshot.revision if engine.snapshot else None,
            "last_error": st.last_error, "subscribers": engine.hub.subscriber_count}
    return JSONResponse(body, status_code=200 if engine.snapshot else 503)


@router.get("/v1/meta", response_model=s.MetaOut, summary="Service, programme and privacy information")
def meta(
    snap: Annotated[Snapshot, Depends(deps.snapshot)],
    engine: Annotated[Engine, Depends(deps.engine)],
    clock: Annotated[Clock, Depends(deps.clock)],
) -> s.MetaOut:
    p = snap.programme
    c = p.conference
    return s.MetaOut(
        service="Attune API", version=__version__, state=engine.status.state, edition=snap.version.edition,
        revision=snap.revision, generated_at=snap.version.generated_at, source=snap.source,
        built_at=datetime.fromtimestamp(snap.built_at_ms / 1000, tz=UTC).isoformat(),
        conference=s.ConferenceOut(
            name=c.name, full_name=c.full_name, year=c.year, timezone=c.timezone, location=c.location,
            start=snap.iso(c.start_ms), end=snap.iso(c.end_ms), days=list(p.days),
            accessibility_url=c.accessibility_url, url=c.url,
        ),
        counts={"items": len(p.items), "units": len(p.units), "people": len(p.people), "rooms": len(p.rooms),
                "topics": len(snap.topics)},
        intelligence=snap.stats, data_quality=p.quality, now=snap.iso(clock.now_ms()),
        simulated_now=clock.simulated, privacy=PRIVACY_PROMISES, attribution=ATTRIBUTION,
    )


@router.get("/v1/days", response_model=list[s.DayOut], summary="Conference days (conference-local dates)")
def days(snap: Annotated[Snapshot, Depends(deps.snapshot)]) -> list[s.DayOut]:
    out = []
    for d in snap.programme.days:
        units = [u for u in snap.programme.units.values() if u.day == d and u.attendable]
        out.append(s.DayOut(date=d, label=present.day_label(snap, d), sessions=len(units),
                            items=sum(len(u.item_ids) for u in units)))
    return out
