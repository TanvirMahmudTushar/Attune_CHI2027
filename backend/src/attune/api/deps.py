from __future__ import annotations

from fastapi import Request

from attune.api.errors import NotReady
from attune.clock import Clock
from attune.engine import Engine
from attune.snapshot import Snapshot


def engine(request: Request) -> Engine:
    return request.app.state.engine


def clock(request: Request) -> Clock:
    return request.app.state.clock


def snapshot(request: Request) -> Snapshot:
    snap = request.app.state.engine.snapshot
    if snap is None:
        raise NotReady()
    return snap
