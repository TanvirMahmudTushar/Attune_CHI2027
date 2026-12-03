"""Clean, immutable domain model of a conference programme.

The upstream feed is the conference system's native export: camelCase, epoch-millisecond dates,
nulls everywhere, conventions that drift between years. Everything downstream of
:mod:`attune.feed.normalize` works only with these types.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum

from attune.domain.formats import Format


class Crowd(StrEnum):
    """A sensory-load proxy derived from room capacity and format."""

    CALM = "calm"
    MODERATE = "moderate"
    BUSY = "busy"
    UNKNOWN = "unknown"


class Status(StrEnum):
    SCHEDULED = "scheduled"
    CANCELLED = "cancelled"
    RELOCATED = "relocated"
    RESCHEDULED = "rescheduled"


class UnitKind(StrEnum):
    SESSION = "session"
    EVENT = "event"


@dataclass(frozen=True, slots=True)
class Conference:
    id: int
    name: str
    full_name: str
    year: int
    start_ms: int
    end_ms: int
    timezone: str
    location: str
    url: str | None
    accessibility_url: str | None


@dataclass(frozen=True, slots=True)
class Floor:
    id: int
    name: str
    order: int
    building: str
    map_url: str | None


@dataclass(frozen=True, slots=True)
class Room:
    id: int
    name: str
    capacity: int | None
    setup: str | None
    floor_id: int | None
    note: str | None


@dataclass(frozen=True, slots=True)
class Person:
    id: int
    name: str


@dataclass(frozen=True, slots=True)
class Author:
    person_id: int
    name: str
    institution: str | None
    country: str | None


@dataclass(frozen=True, slots=True)
class Item:
    """An individual contribution: a paper, poster, workshop, demo..."""

    id: int
    title: str
    abstract: str
    format: Format
    type_name: str
    authors: tuple[Author, ...]
    unit_uids: tuple[str, ...]
    duration_min: int | None
    doi_url: str | None
    video_url: str | None
    award: str | None
    is_remote: bool


@dataclass(frozen=True, slots=True)
class RestWindow:
    start_ms: int
    end_ms: int
    kind: str  # "break" | "lunch"


@dataclass(frozen=True, slots=True)
class Unit:
    """Something you can physically attend at a time and place: a session or a standalone event."""

    uid: str  # "s:<id>" or "e:<id>" — sessions and events live in different upstream collections
    id: int
    kind: UnitKind
    title: str
    description: str
    format: Format
    type_name: str
    start_ms: int
    end_ms: int
    day: str  # conference-local ISO date
    room_id: int | None
    item_ids: tuple[int, ...]
    chair_ids: tuple[int, ...]
    status: Status
    status_note: str | None
    invitation_only: bool
    is_remote: bool

    @property
    def duration_min(self) -> int:
        return max(0, (self.end_ms - self.start_ms) // 60_000)

    @property
    def attendable(self) -> bool:
        return (
            self.status is not Status.CANCELLED
            and not self.invitation_only
            and self.format is not Format.BREAK
            and self.end_ms > self.start_ms
        )


@dataclass(frozen=True, slots=True)
class Programme:
    conference: Conference
    floors: dict[int, Floor]
    rooms: dict[int, Room]
    people: dict[int, Person]
    items: dict[int, Item]
    units: dict[str, Unit]
    rest_windows: tuple[RestWindow, ...]
    days: tuple[str, ...]
    quality: dict[str, int] = field(default_factory=dict)

    def floor_of(self, room_id: int | None) -> Floor | None:
        if room_id is None or (room := self.rooms.get(room_id)) is None or room.floor_id is None:
            return None
        return self.floors.get(room.floor_id)
