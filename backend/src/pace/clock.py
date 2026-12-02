"""A single source of 'now', so demos and tests can travel in time."""

from __future__ import annotations

import time
from datetime import datetime


class Clock:
    def __init__(self, simulated_now: str | None = None) -> None:
        self._offset_ms = 0
        if simulated_now:
            target = int(datetime.fromisoformat(simulated_now).timestamp() * 1000)
            self._offset_ms = target - int(time.time() * 1000)

    @property
    def simulated(self) -> bool:
        return self._offset_ms != 0

    def now_ms(self) -> int:
        return int(time.time() * 1000) + self._offset_ms
