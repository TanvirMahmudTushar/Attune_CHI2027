"""What changed between two programme revisions — in terms attendees care about."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from attune.domain.models import Programme, Status, Unit


class ChangeKind(StrEnum):
    ADDED = "added"
    REMOVED = "removed"
    CANCELLED = "cancelled"
    TIME = "time_changed"
    ROOM = "room_changed"
    TITLE = "title_changed"
    CONTENTS = "contents_changed"


@dataclass(frozen=True, slots=True)
class Change:
    uid: str
    kind: ChangeKind
    title: str
    message: str
    before: dict[str, object] | None = None
    after: dict[str, object] | None = None


def _room(p: Programme, room_id: int | None) -> str:
    return p.rooms[room_id].name if room_id is not None and room_id in p.rooms else "a room to be confirmed"


def unit_changes(uid: str, old: Unit | None, new: Unit | None, p_old: Programme, p_new: Programme, fmt_time) -> list[Change]:
    if old is None and new is not None:
        return [Change(uid, ChangeKind.ADDED, new.title, f"New: “{new.title}”.")]
    if new is None and old is not None:
        return [Change(uid, ChangeKind.REMOVED, old.title, f"“{old.title}” was removed from the programme.")]
    assert old is not None and new is not None
    out: list[Change] = []
    if new.status is Status.CANCELLED and old.status is not Status.CANCELLED:
        out.append(Change(uid, ChangeKind.CANCELLED, new.title, f"“{new.title}” is cancelled." + (f" {new.status_note}" if new.status_note and new.status_note != "This session is cancelled." else "")))
    if (old.start_ms, old.end_ms) != (new.start_ms, new.end_ms):
        out.append(Change(uid, ChangeKind.TIME, new.title,
                          f"“{new.title}” moved from {fmt_time(old.start_ms)} to {fmt_time(new.start_ms)}.",
                          {"start_ms": old.start_ms, "end_ms": old.end_ms}, {"start_ms": new.start_ms, "end_ms": new.end_ms}))
    if old.room_id != new.room_id:
        out.append(Change(uid, ChangeKind.ROOM, new.title,
                          f"“{new.title}” moved from {_room(p_old, old.room_id)} to {_room(p_new, new.room_id)}.",
                          {"room_id": old.room_id}, {"room_id": new.room_id}))
    if old.title != new.title:
        out.append(Change(uid, ChangeKind.TITLE, new.title, f"“{old.title}” is now called “{new.title}”."))
    if set(old.item_ids) != set(new.item_ids):
        out.append(Change(uid, ChangeKind.CONTENTS, new.title, f"The talks in “{new.title}” changed."))
    return out


def diff_programmes(old: Programme, new: Programme, fmt_time) -> list[Change]:
    changes: list[Change] = []
    for uid in sorted(set(old.units) | set(new.units)):
        changes.extend(unit_changes(uid, old.units.get(uid), new.units.get(uid), old, new, fmt_time))
    return changes
