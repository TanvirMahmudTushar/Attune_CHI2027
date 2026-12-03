"""The energy model: transparent, user-adjustable pacing estimates (not medical advice).

Inspired by spoon theory. Every number here is a *default the attendee can change*, and every cost
is returned with its breakdown so the app can show *why* something is tiring.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from attune.domain.formats import FORMAT_INFO, Format
from attune.domain.models import Crowd, Floor, Programme, Room, Unit


class Sensitivity(StrEnum):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"

    @property
    def factor(self) -> float:
        return {"low": 0.5, "normal": 1.0, "high": 1.5}[self.value]


class WalkTier(StrEnum):
    SAME_ROOM = "same_room"
    SAME_FLOOR = "same_floor"
    OTHER_FLOOR = "other_floor"
    OTHER_BUILDING = "other_building"
    UNKNOWN = "unknown"


WALK_COST = {
    WalkTier.SAME_ROOM: 0.0,
    WalkTier.SAME_FLOOR: 0.5,
    WalkTier.OTHER_FLOOR: 1.0,
    WalkTier.OTHER_BUILDING: 1.5,
    WalkTier.UNKNOWN: 0.5,
}

BUDGET_PRESETS = {"low": 6.0, "medium": 10.0, "high": 14.0}
_CROWD_COST = {Crowd.CALM: 0.0, Crowd.MODERATE: 0.5, Crowd.BUSY: 1.0, Crowd.UNKNOWN: 0.25}
_BUSY_FORMATS = {Format.POSTERS, Format.DEMOS, Format.LATE_BREAKING, Format.MEETUP, Format.EVENT, Format.KEYNOTE}


def crowd_level(unit: Unit, room: Room | None) -> Crowd:
    cap = room.capacity if room else None
    if unit.format in _BUSY_FORMATS:
        return Crowd.MODERATE if (cap is not None and cap <= 120) else Crowd.BUSY
    if cap is None:
        return Crowd.UNKNOWN
    if cap <= 150:
        return Crowd.CALM
    if cap <= 500:
        return Crowd.MODERATE
    return Crowd.BUSY


def walk_tier(a_room: int | None, b_room: int | None, programme: Programme) -> WalkTier:
    if a_room is None or b_room is None:
        return WalkTier.UNKNOWN
    if a_room == b_room:
        return WalkTier.SAME_ROOM
    fa: Floor | None = programme.floor_of(a_room)
    fb: Floor | None = programme.floor_of(b_room)
    if fa is None or fb is None:
        return WalkTier.UNKNOWN
    if fa.id == fb.id:
        return WalkTier.SAME_FLOOR
    if fa.building == fb.building:
        return WalkTier.OTHER_FLOOR
    return WalkTier.OTHER_BUILDING


@dataclass(frozen=True, slots=True)
class EnergyPrefs:
    budget: float = BUDGET_PRESETS["medium"]
    crowds: Sensitivity = Sensitivity.NORMAL
    walking: Sensitivity = Sensitivity.NORMAL
    social: Sensitivity = Sensitivity.NORMAL


@dataclass(frozen=True, slots=True)
class Cost:
    base: float
    crowd: float
    social: float

    @property
    def total(self) -> float:
        return round(self.base + self.crowd + self.social, 2)


class EnergyModel:
    BACK_TO_BACK_MIN = 10  # less than this between sessions: no time to recover
    BACK_TO_BACK_COST = 0.25
    RECOVERY_MIN = 45  # a gap this long lets you recover a little
    RECOVERY_CREDIT = 0.5

    def __init__(self, programme: Programme, prefs: EnergyPrefs) -> None:
        self.programme = programme
        self.prefs = prefs

    def unit_cost(self, unit: Unit) -> tuple[Cost, Crowd]:
        info = FORMAT_INFO[unit.format]
        hours_factor = max(0.5, min(unit.duration_min / 90.0, 4.0)) ** 0.8  # long sessions: diminishing
        base = info.base_energy * hours_factor
        if info.standing:
            base += 0.25 * self.prefs.walking.factor
        room = self.programme.rooms.get(unit.room_id) if unit.room_id is not None else None
        crowd = crowd_level(unit, room)
        crowd_cost = _CROWD_COST[crowd] * self.prefs.crowds.factor
        social_cost = (0.5 if info.social else 0.0) * self.prefs.social.factor
        return Cost(round(base, 2), round(crowd_cost, 2), round(social_cost, 2)), crowd

    def transition(self, prev: Unit | None, nxt: Unit) -> tuple[float, WalkTier | None, int | None]:
        """Energy for getting from ``prev`` to ``nxt`` (walking, no-break strain, recovery)."""
        if prev is None:
            return 0.0, None, None
        tier = walk_tier(prev.room_id, nxt.room_id, self.programme)
        gap = (nxt.start_ms - prev.end_ms) // 60_000
        cost = WALK_COST[tier] * self.prefs.walking.factor
        if gap < self.BACK_TO_BACK_MIN:
            cost += self.BACK_TO_BACK_COST
        elif gap >= self.RECOVERY_MIN:
            cost -= self.RECOVERY_CREDIT
        return round(cost, 2), tier, int(gap)
