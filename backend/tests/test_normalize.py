from attune.domain.formats import Format
from attune.domain.models import Status
from attune.feed.normalize import normalize


def test_units_and_items(raw_feed):
    p = normalize(raw_feed)
    assert len(p.items) == 17  # break content excluded
    assert "s:11" not in p.units  # session pointing to a missing time slot
    assert p.quality["session_unscheduled"] == 1
    assert {"e:50", "e:51"} <= set(p.units)


def test_status_and_flags(raw_feed):
    p = normalize(raw_feed)
    kids = p.units["s:7"]
    assert kids.status is Status.CANCELLED
    assert kids.title == "Kids & Code"  # marker stripped from the title
    assert kids.status_note == "Speaker withdrew"
    assert not kids.attendable
    assert p.units["e:51"].invitation_only
    assert not p.units["e:51"].attendable


def test_rooms_floors_and_capacity(raw_feed):
    p = normalize(raw_feed)
    assert p.rooms[4].capacity is None  # capacity 0 means unknown
    assert p.rooms[5].floor_id is None
    assert p.floors[1].name == "Convention Center - Level 1"
    assert p.floors[1].building == p.floors[2].building == "Convention Center"
    assert p.floors[3].building == "Hotel"


def test_days_use_conference_timezone(raw_feed):
    p = normalize(raw_feed)
    assert p.days == ("2027-05-10", "2027-05-11")
    assert p.units["e:50"].day == "2027-05-10"  # 18:00 New York is already the 11th in UTC


def test_formats_and_text(raw_feed):
    p = normalize(raw_feed)
    assert p.units["s:1"].format is Format.KEYNOTE
    assert p.units["s:6"].format is Format.POSTERS
    assert p.units["e:50"].format is Format.EVENT
    assert p.items[2].title == "Blind Users and Mobile App Barriers & Fixes"
    assert "n=68" in p.items[2].abstract
    assert any(w.kind == "lunch" for w in p.rest_windows)


def test_authors_and_unicode_names(raw_feed):
    p = normalize(raw_feed)
    names = [a.name for a in p.items[1].authors]
    assert names == ["Zoë Müller", "Amina Haddad"]
    assert p.items[9].authors[0].name == "太郎 山田"


def test_survives_garbage():
    p = normalize({"conference": None, "sessions": "nope", "contents": [None, 3, {"id": "x"}], "people": [{}]})
    assert p.items == {} and p.units == {}


def test_placeholder_abstracts_are_treated_as_missing(raw_feed):
    import copy

    from attune.feed.normalize import is_placeholder

    for text in ("TBD", "tba.", "To be announced", "Coming soon!", "N/A", "—TBC—"):
        assert is_placeholder(text), text
    assert not is_placeholder("TBD-based scheduling improves outcomes for nurses.")
    feed = copy.deepcopy(raw_feed)
    feed["contents"][0]["abstract"] = "TBD"
    p = normalize(feed)
    assert p.items[1].abstract == "" and p.quality["placeholder_abstracts"] == 1
