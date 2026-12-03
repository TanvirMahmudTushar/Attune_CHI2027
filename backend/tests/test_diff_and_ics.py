import copy

from attune.feed.diff import ChangeKind, diff_programmes
from attune.feed.normalize import normalize
from attune.ics import build_calendar


def test_diff_detects_attendee_relevant_changes(raw_feed):
    old = normalize(raw_feed)
    changed = copy.deepcopy(raw_feed)
    s = {x["id"]: x for x in changed["sessions"]}
    s[2]["roomId"] = 2  # Accessibility I moves room
    s[3]["addons"] = {"cancelled": True}  # Virtual Worlds cancelled
    s[4]["timeSlotId"] = 7  # Wellbeing moves to the afternoon
    changed["sessions"] = [x for x in changed["sessions"] if x["id"] != 9]  # Education removed
    new = normalize(changed)
    kinds = {(c.uid, c.kind) for c in diff_programmes(old, new, lambda ms: str(ms))}
    assert ("s:2", ChangeKind.ROOM) in kinds
    assert ("s:3", ChangeKind.CANCELLED) in kinds
    assert ("s:4", ChangeKind.TIME) in kinds
    assert ("s:9", ChangeKind.REMOVED) in kinds


def test_identical_programmes_have_no_changes(raw_feed):
    assert diff_programmes(normalize(raw_feed), normalize(raw_feed), str) == []


def test_ics_is_rfc5545_shaped(snap):
    units = [snap.programme.units[u] for u in ("s:2", "s:7")]
    ics = build_calendar(units, snap.programme, now_ms=1_800_000_000_000, revision=3)
    assert ics.startswith("BEGIN:VCALENDAR\r\n") and ics.endswith("END:VCALENDAR\r\n")
    assert ics.count("BEGIN:VEVENT") == 2
    assert "STATUS:CANCELLED" in ics  # the cancelled session is marked, not hidden
    assert "SUMMARY:Kids & Code" in ics
    for line in ics.split("\r\n"):
        assert len(line.encode("utf-8")) <= 75
    assert "LOCATION:Room 101\\, Convention Center - Level 1" in ics
