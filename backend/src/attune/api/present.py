"""Domain → API representation. Pure functions of a snapshot."""

from __future__ import annotations

from attune.api import schemas as s
from attune.domain.formats import FORMAT_INFO
from attune.domain.models import Item, Unit
from attune.planner.energy import WalkTier, crowd_level
from attune.snapshot import Snapshot

WALK_LABELS = {
    WalkTier.SAME_ROOM: "Same room",
    WalkTier.SAME_FLOOR: "Same floor",
    WalkTier.OTHER_FLOOR: "Different floor",
    WalkTier.OTHER_BUILDING: "Different building",
    WalkTier.UNKNOWN: "Room to be confirmed",
}


def room(snap: Snapshot, room_id: int | None) -> s.RoomOut | None:
    if room_id is None or (r := snap.programme.rooms.get(room_id)) is None:
        return None
    f = snap.programme.floor_of(room_id)
    return s.RoomOut(
        id=r.id, name=r.name, capacity=r.capacity,
        floor=s.FloorOut(id=f.id, name=f.name, order=f.order, building=f.building, map_url=f.map_url) if f else None,
    )


def unit_ref(snap: Snapshot, u: Unit) -> s.UnitRef:
    r = snap.programme.rooms.get(u.room_id) if u.room_id is not None else None
    return s.UnitRef(uid=u.uid, title=u.title, day=u.day, start_ms=u.start_ms, end_ms=u.end_ms,
                     time_label=snap.time_label(u), room=r.name if r else None, status=u.status)


def unit(snap: Snapshot, u: Unit) -> s.UnitOut:
    r = snap.programme.rooms.get(u.room_id) if u.room_id is not None else None
    return s.UnitOut(
        uid=u.uid, kind=u.kind, title=u.title, format=u.format, format_label=FORMAT_INFO[u.format].label,
        type_name=u.type_name, start=snap.iso(u.start_ms), end=snap.iso(u.end_ms), start_ms=u.start_ms,
        end_ms=u.end_ms, day=u.day, time_label=snap.time_label(u), duration_min=u.duration_min,
        room=room(snap, u.room_id), crowd=crowd_level(u, r), status=u.status, status_note=u.status_note,
        invitation_only=u.invitation_only, is_remote=u.is_remote, item_count=len(u.item_ids),
    )


def unit_detail(snap: Snapshot, u: Unit) -> s.UnitDetail:
    p = snap.programme
    return s.UnitDetail(
        **unit(snap, u).model_dump(),
        description=u.description,
        chairs=[p.people[c].name for c in u.chair_ids if c in p.people],
        items=[item(snap, p.items[i]) for i in u.item_ids if i in p.items],
    )


def authors_short(it: Item) -> str:
    names = [a.name for a in it.authors]
    if not names:
        return ""
    if len(names) <= 3:
        return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    return f"{', '.join(names[:2])} and {len(names) - 2} others"


def item(snap: Snapshot, it: Item) -> s.ItemOut:
    t = snap.topic_of(it.id)
    row = snap.row_of.get(it.id)
    units = [snap.programme.units[u] for u in it.unit_uids if u in snap.programme.units]
    units.sort(key=lambda u: u.start_ms)
    return s.ItemOut(
        id=it.id, title=it.title, format=it.format, format_label=FORMAT_INFO[it.format].label,
        type_name=it.type_name, authors_short=authors_short(it), award=it.award, doi_url=it.doi_url,
        video_url=it.video_url, topic=s.TopicRef(id=t.id, label=t.label) if t else None,
        keyphrases=list(snap.item_terms[row][:5]) if row is not None else [],
        sessions=[unit_ref(snap, u) for u in units],
    )


def item_detail(snap: Snapshot, it: Item) -> s.ItemDetail:
    return s.ItemDetail(
        **item(snap, it).model_dump(),
        abstract=it.abstract,
        authors=[s.AuthorOut(person_id=a.person_id, name=a.name, institution=a.institution, country=a.country)
                 for a in it.authors],
    )


def day_label(snap: Snapshot, day: str) -> str:
    from datetime import date

    d = date.fromisoformat(day)
    return f"{d:%A} {d.day} {d:%B}"
