"""Minimal, standards-correct iCalendar (RFC 5545) export. Times are UTC; calendars localise."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, datetime

from attune.domain.models import Programme, Unit

_PRODID = "-//Attune//CHI, tuned to you//EN"


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r\n", "\\n").replace("\n", "\\n")


def _fold(line: str) -> str:
    """Fold lines at 75 octets without splitting UTF-8 sequences (RFC 5545 §3.1)."""
    out, current = [], b""
    for ch in line:
        enc = ch.encode("utf-8")
        if len(current) + len(enc) > (75 if not out else 74):
            out.append(current.decode("utf-8"))
            current = b""
        current += enc
    out.append(current.decode("utf-8"))
    return "\r\n ".join(out)


def _dt(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=UTC).strftime("%Y%m%dT%H%M%SZ")


def build_calendar(units: Iterable[Unit], programme: Programme, *, now_ms: int, revision: int | str) -> str:
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", f"PRODID:{_PRODID}", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
             f"X-WR-CALNAME:{_escape(programme.conference.name)} — my plan"]
    for u in units:
        room = programme.rooms.get(u.room_id) if u.room_id is not None else None
        floor = programme.floor_of(u.room_id)
        location = ", ".join(x for x in (room.name if room else None, floor.name if floor else None) if x)
        description = u.description or ""
        if u.status_note:
            description = f"{u.status_note}\n\n{description}".strip()
        description += "\n\nProgramme data © ACM CHI, licensed under CC BY-NC-SA 4.0."
        lines += [
            "BEGIN:VEVENT",
            f"UID:{u.uid.replace(':', '-')}-{programme.conference.id}@attune.chi",
            f"DTSTAMP:{_dt(now_ms)}",
            f"DTSTART:{_dt(u.start_ms)}",
            f"DTEND:{_dt(u.end_ms)}",
            f"SUMMARY:{_escape(u.title)}",
            f"SEQUENCE:{int(revision) if str(revision).isdigit() else 0}",
        ]
        if location:
            lines.append(f"LOCATION:{_escape(location)}")
        lines.append(f"DESCRIPTION:{_escape(description.strip())}")
        if u.status.value == "cancelled":
            lines.append("STATUS:CANCELLED")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n"
