from __future__ import annotations

from fastapi import Request

from pace.api.errors import NotReady
from pace.clock import Clock
from pace.engine import Engine
from pace.snapshot import Snapshot


def engine(request: Request) -> Engine:
    return request.app.state.engine


def clock(request: Request) -> Clock:
    return request.app.state.clock


def snapshot(request: Request) -> Snapshot:
    snap = request.app.state.engine.snapshot
    if snap is None:
        raise NotReady()
    return snap
