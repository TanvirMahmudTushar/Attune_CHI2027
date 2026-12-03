"""Raw feed (conference system native export, schemeVersion 7) → clean :class:`Programme`.

Design rules:
* Never trust a field to exist or have the documented type (the sandbox exists to break apps).
* Never drop data silently: anything odd is counted in ``Programme.quality``.
* All times stay epoch-ms (UTC); "day" is computed in the *conference* time zone.
"""

from __future__ import annotations

import re
from collections import Counter
from datetime import UTC, datetime, timedelta, timezone, tzinfo
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from attune.domain.formats import Format, classify, is_remote
from attune.domain.models import (
    Author,
    Conference,
    Floor,
    Item,
    Person,
    Programme,
    RestWindow,
    Room,
    Status,
    Unit,
    UnitKind,
)
from attune.feed.text import clean_text

_FLOOR_PREFIX = re.compile(r"^\s*(\d+)\s*[.)-]\s*")
_FLOOR_SUFFIX = re.compile(
    r"\s+(?:B?\d+F|[LPM]\d+|level\s+\w+|floor\s+\w+|\d+(?:st|nd|rd|th)\s+floor|upper|lower)$",
    re.IGNORECASE,
)
_CANCELLED = re.compile(r"^\s*\[?\s*cancell?ed\s*\]?\s*[:\-–]?\s*", re.IGNORECASE)
_INVITATION = re.compile(r"invitation[\s-]*only|by invitation", re.IGNORECASE)
# Placeholder abstracts ("TBD") carry no meaning but embed as "vaguely similar to everything".
_PLACEHOLDER = re.compile(
    r"^\W*(?:tbd|tba|tbc|t\.b\.[dac]\.?|to be (?:announced|determined|confirmed|added)|coming soon|"
    r"n/?a|none|null|abstract|placeholder|lorem ipsum.*)\W*$",
    re.IGNORECASE,
)


def is_placeholder(text: str) -> bool:
    return bool(_PLACEHOLDER.match(text))


# --- defensive accessors ---------------------------------------------------------------------
def _int(v: Any) -> int | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, str) and v.strip().lstrip("-").isdigit():
        return int(v)
    return None


def _list(v: Any) -> list[Any]:
    return v if isinstance(v, list) else []


def _dict(v: Any) -> dict[str, Any]:
    return v if isinstance(v, dict) else {}


def _str(v: Any) -> str | None:
    s = clean_text(v)
    return s or None


def conference_tz(name: str | None, offset_min: int | None) -> tzinfo:
    if name:
        try:
            return ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError):
            pass
    return timezone(timedelta(minutes=offset_min or 0))


def local_day(ms: int, tz: tzinfo) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=UTC).astimezone(tz).date().isoformat()


# --- main entry point -------------------------------------------------------------------------
def normalize(raw: dict[str, Any]) -> Programme:
    q: Counter[str] = Counter()

    conf_raw = _dict(raw.get("conference"))
    tz_name = conf_raw.get("timeZoneName") if isinstance(conf_raw.get("timeZoneName"), str) else None
    tz = conference_tz(tz_name, _int(conf_raw.get("timeZoneOffset")))
    conference = Conference(
        id=_int(conf_raw.get("id")) or 0,
        name=_str(conf_raw.get("name")) or _str(conf_raw.get("shortName")) or "CHI",
        full_name=_str(conf_raw.get("fullName")) or "",
        year=_int(conf_raw.get("year")) or 0,
        start_ms=_int(conf_raw.get("startDate")) or 0,
        end_ms=_int(conf_raw.get("endDate")) or 0,
        timezone=tz_name or str(tz),
        location=_str(conf_raw.get("location")) or "",
        url=_str(conf_raw.get("url")),
        accessibility_url=_str(conf_raw.get("accessibilityFaqUrl")),
    )

    # Floors & rooms ----------------------------------------------------------------------
    floors: dict[int, Floor] = {}
    room_floor: dict[int, int] = {}
    for idx, f in enumerate(_list(raw.get("floors"))):
        fid = _int(_dict(f).get("id"))
        if fid is None:
            q["floors_without_id"] += 1
            continue
        raw_name = clean_text(f.get("name")) or f"Floor {idx + 1}"
        m = _FLOOR_PREFIX.match(raw_name)
        order = int(m.group(1)) if m else idx
        name = _FLOOR_PREFIX.sub("", raw_name)
        building = name.split(" - ")[0].strip() if " - " in name else _FLOOR_SUFFIX.sub("", name)
        floors[fid] = Floor(fid, name, order, building, _str(f.get("mapImageUrl")))
        for rid in _list(f.get("roomIds")):
            if (rid := _int(rid)) is not None:
                room_floor[rid] = fid

    rooms: dict[int, Room] = {}
    for r in _list(raw.get("rooms")):
        rid = _int(_dict(r).get("id"))
        if rid is None:
            continue
        cap = _int(r.get("capacity"))
        if cap is not None and cap <= 0:
            q["rooms_zero_capacity"] += 1
            cap = None  # 0 means "unknown", not "empty"
        rooms[rid] = Room(rid, clean_text(r.get("name")) or f"Room {rid}", cap,
                          _str(r.get("setup")), room_floor.get(rid), _str(r.get("note")))

    # People --------------------------------------------------------------------------------
    people: dict[int, Person] = {}
    for p in _list(raw.get("people")):
        pid = _int(_dict(p).get("id"))
        if pid is None:
            continue
        parts = [clean_text(p.get(k)) for k in ("firstName", "middleInitial", "lastName")]
        name = " ".join(x for x in parts if x) or "Unknown author"
        people[pid] = Person(pid, name)

    # Lookups ---------------------------------------------------------------------------------
    type_names: dict[int, str] = {}
    type_duration: dict[int, int] = {}
    for t in _list(raw.get("contentTypes")):
        tid = _int(_dict(t).get("id"))
        if tid is None:
            continue
        type_names[tid] = clean_text(t.get("displayName") or t.get("name"))
        if (d := _int(t.get("duration"))) and d > 0:
            type_duration[tid] = d
    recognitions = {
        rid: clean_text(_dict(r).get("name"))
        for r in _list(raw.get("recognitions"))
        if (rid := _int(_dict(r).get("id"))) is not None
    }
    slots = {
        sid: _dict(s) for s in _list(raw.get("timeSlots")) if (sid := _int(_dict(s).get("id"))) is not None
    }

    # Units (sessions + events) ---------------------------------------------------------------
    units: dict[str, Unit] = {}
    raw_contents = {
        cid: _dict(c) for c in _list(raw.get("contents")) if (cid := _int(_dict(c).get("id"))) is not None
    }

    def unit_format(type_id: int | None, title: str, content_ids: list[int], default: Format) -> tuple[Format, str]:
        tname = type_names.get(type_id or -1, "")
        fmt = classify(tname, Format.OTHER)
        if fmt in (Format.OTHER, Format.EVENT):
            by_title = classify(title, Format.OTHER)
            if by_title is not Format.OTHER:
                fmt = by_title
        if fmt is Format.OTHER and content_ids:
            votes = Counter(
                classify(type_names.get(_int(raw_contents[c].get("typeId")) or -1, ""))
                for c in content_ids if c in raw_contents
            )
            if votes:
                fmt = votes.most_common(1)[0][0]
        return (default if fmt is Format.OTHER else fmt), tname

    def status_of(name: str, addons: dict[str, Any]) -> tuple[Status, str | None, str]:
        title = name
        if addons.get("cancelled") is True or _CANCELLED.match(name):
            title = _CANCELLED.sub("", name) or name
            reason = _str(addons.get("cancelledReason"))
            return Status.CANCELLED, reason or "This session is cancelled.", title
        if (moved := _int(addons.get("relocatedFrom"))) is not None:
            old = rooms.get(moved)
            note = f"Moved from {old.name}" if old else "Moved to a different room"
            if reason := _str(addons.get("relocatedReason")):
                note += f" ({reason.lower()})"
            return Status.RELOCATED, note + ".", title
        if _list(addons.get("rescheduleHistory")):
            return Status.RESCHEDULED, "The time of this session has changed.", title
        return Status.SCHEDULED, None, title

    def add_unit(kind: UnitKind, u: dict[str, Any], start: int | None, end: int | None, default: Format) -> None:
        uid_num = _int(u.get("id"))
        if uid_num is None:
            q[f"{kind}_without_id"] += 1
            return
        if start is None or end is None:
            q[f"{kind}_unscheduled"] += 1
            return
        if end < start:
            q[f"{kind}_negative_duration"] += 1
            start, end = end, start
        name = clean_text(u.get("name")) or "Untitled session"
        status, note, title = status_of(name, _dict(u.get("addons")))
        content_ids = [c for c in (_int(x) for x in _list(u.get("contentIds"))) if c is not None]
        dangling = [c for c in content_ids if c not in raw_contents]
        q["dangling_content_refs"] += len(dangling)
        content_ids = [c for c in content_ids if c in raw_contents and not raw_contents[c].get("isBreak")]
        fmt, tname = unit_format(_int(u.get("typeId")), title, content_ids, default)
        description = clean_text(u.get("description"), max_len=2000)
        room_id = _int(u.get("roomId"))
        if room_id is not None and room_id not in rooms:
            q["unknown_room_refs"] += 1
            room_id = None
        if room_id is None:
            q["units_without_room"] += 1
        if status is Status.CANCELLED:
            q["cancelled_units"] += 1
        uid = f"{'s' if kind is UnitKind.SESSION else 'e'}:{uid_num}"
        units[uid] = Unit(
            uid=uid, id=uid_num, kind=kind, title=title, description=description, format=fmt,
            type_name=tname, start_ms=start, end_ms=end, day=local_day(start, tz), room_id=room_id,
            item_ids=tuple(dict.fromkeys(content_ids)),
            chair_ids=tuple(c for c in (_int(x) for x in _list(u.get("chairIds"))) if c is not None),
            status=status, status_note=note,
            invitation_only=bool(_INVITATION.search(f"{title} {description}")),
            is_remote=is_remote(tname),
        )

    for s in _list(raw.get("sessions")):
        s = _dict(s)
        slot = slots.get(_int(s.get("timeSlotId")) or -1, {})
        add_unit(UnitKind.SESSION, s, _int(slot.get("startDate")), _int(slot.get("endDate")), Format.OTHER)
    for e in _list(raw.get("events")):
        e = _dict(e)
        add_unit(UnitKind.EVENT, e, _int(e.get("startDate")), _int(e.get("endDate")), Format.EVENT)

    # Items ----------------------------------------------------------------------------------------
    unit_by_raw: dict[tuple[str, int], str] = {(u.kind.value, u.id): u.uid for u in units.values()}
    items: dict[int, Item] = {}
    for cid, c in raw_contents.items():
        if c.get("isBreak"):
            continue
        tid = _int(c.get("typeId"))
        tname = type_names.get(tid or -1, "")
        title = clean_text(c.get("title")) or "Untitled"
        abstract = clean_text(c.get("abstract"), max_len=6000)
        if abstract and is_placeholder(abstract):
            q["placeholder_abstracts"] += 1
            abstract = ""
        if not abstract:
            q["items_without_abstract"] += 1
        authors: list[Author] = []
        for a in _list(c.get("authors")):
            a = _dict(a)
            pid = _int(a.get("personId"))
            if pid is None:
                continue
            aff = _dict(_list(a.get("affiliations"))[0]) if _list(a.get("affiliations")) else {}
            person = people.get(pid)
            authors.append(Author(pid, person.name if person else "Unknown author",
                                  _str(aff.get("institution")), _str(aff.get("country"))))
        addons = _dict(c.get("addons"))
        award = _str(c.get("award"))
        if not award:
            names = [recognitions.get(r) for r in (_int(x) for x in _list(c.get("recognitionIds"))) if r]
            award = next((n for n in names if n), None)
        if award:
            award = award.replace("_", " ").title()
        unit_uids = [
            uid
            for kind, key in (("session", "sessionIds"), ("event", "eventIds"))
            for rid in (_int(x) for x in _list(c.get(key)))
            if rid is not None and (uid := unit_by_raw.get((kind, rid)))
        ]
        items[cid] = Item(
            id=cid, title=title, abstract=abstract, format=classify(tname), type_name=tname,
            authors=tuple(authors), unit_uids=tuple(dict.fromkeys(unit_uids)),
            duration_min=_int(c.get("durationOverride")) or type_duration.get(tid or -1),
            doi_url=_str(_dict(addons.get("doi")).get("url")),
            video_url=_str(_dict(addons.get("Presentation Video")).get("url")),
            award=award, is_remote=is_remote(tname),
        )
        if not unit_uids:
            q["items_unscheduled"] += 1

    # Rest windows ------------------------------------------------------------------------------------
    rest: set[RestWindow] = set()
    for s in slots.values():
        kind = str(s.get("type") or "").upper()
        start, end = _int(s.get("startDate")), _int(s.get("endDate"))
        if kind in ("BREAK", "LUNCH") and start is not None and end is not None and end > start:
            rest.add(RestWindow(start, end, kind.lower()))
    for u in units.values():
        if u.format is Format.BREAK:
            rest.add(RestWindow(u.start_ms, u.end_ms, "lunch" if "lunch" in u.title.lower() else "break"))

    days = tuple(sorted({u.day for u in units.values() if u.attendable}))
    q["units"] = len(units)
    q["items"] = len(items)
    return Programme(
        conference=conference, floors=floors, rooms=rooms, people=people, items=items, units=units,
        rest_windows=tuple(sorted(rest, key=lambda w: (w.start_ms, w.end_ms))), days=days,
        quality=dict(q),
    )
