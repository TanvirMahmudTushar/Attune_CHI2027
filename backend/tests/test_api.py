import pytest

from attune.planner.energy import BUDGET_PRESETS
from tests.conftest import make_client, wait_ready

DAY = "2027-05-10"


def test_health_ready_meta(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/ready").status_code == 200
    meta = client.get("/v1/meta").json()
    assert meta["conference"]["timezone"] == "America/New_York"
    assert meta["counts"]["items"] == 17
    assert meta["privacy"] and "CC BY-NC-SA" in meta["attribution"]


def test_security_headers(client):
    r = client.get("/v1/meta")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["referrer-policy"] == "no-referrer"
    assert "default-src 'none'" in r.headers["content-security-policy"]
    post = client.post("/v1/recommendations", json={"interests": {"item_ids": [1]}})
    assert post.headers["cache-control"] == "no-store"  # personalised responses are never cached


def test_days_and_schedule(client):
    days = client.get("/v1/days").json()
    assert [d["date"] for d in days] == [DAY, "2027-05-11"]
    units = client.get("/v1/schedule", params={"day": DAY}).json()
    assert units == sorted(units, key=lambda u: u["start_ms"])
    kids = next(u for u in units if u["uid"] == "s:7")
    assert kids["status"] == "cancelled" and kids["status_note"] == "Speaker withdrew"
    assert all(u["start"].endswith("-04:00") for u in units)  # conference-local ISO times


def test_unit_and_item_detail(client):
    unit = client.get("/v1/units/s:2").json()
    assert [i["id"] for i in unit["items"]] == [1, 2]
    assert unit["room"]["floor"]["building"] == "Convention Center"
    item = client.get("/v1/items/1").json()
    assert item["authors"][0]["name"] == "Zoë Müller"
    assert item["sessions"][0]["uid"] == "s:2"


def test_not_found_is_problem_json(client):
    r = client.get("/v1/units/s:424242")
    assert r.status_code == 404
    assert r.headers["content-type"].startswith("application/problem+json")
    assert r.json()["title"] == "Not found"


def test_search_endpoint(client):
    r = client.get("/v1/search", params={"q": "müller"}).json()
    assert {i["id"] for i in r["items"]} >= {1, 8, 13}
    r = client.get("/v1/search", params={"q": "Wellbeing"}).json()
    assert any(s["uid"] == "s:4" for s in r["sessions"])


def test_topics(client):
    topics = client.get("/v1/topics").json()
    assert sum(t["size"] for t in topics) == 17
    one = client.get(f"/v1/topics/{topics[0]['id']}").json()
    assert one["examples"]


def test_recommendations_and_explanations(client):
    body = {"interests": {"item_ids": [1]}, "limit": 3}
    r = client.post("/v1/recommendations", json=body).json()
    assert len(r["recommendations"]) == 3
    assert all(rec["why"] for rec in r["recommendations"])
    assert 1 not in [rec["item"]["id"] for rec in r["recommendations"]]


def test_unknown_ids_are_reported_not_fatal(client):
    r = client.post("/v1/recommendations", json={"interests": {"item_ids": [1, 999999]}}).json()
    assert r["ignored"] == ["item 999999"]


def test_wildcard_and_people(client):
    w = client.post("/v1/wildcard", json={"interests": {"item_ids": [1, 2]}}).json()
    assert w["item"] and w["why"].startswith("Something different")
    people = client.post("/v1/people", json={"interests": {"item_ids": [1]}}).json()
    assert people and all(p["why"] for p in people)


def test_plan_personalised(client):
    body = {"day": DAY, "interests": {"item_ids": [1, 13]}, "energy": {"level": "medium"}}
    plan = client.post("/v1/plan", json=body).json()
    assert plan["personalised"] and plan["budget"] == BUDGET_PRESETS["medium"]
    sessions = [e for e in plan["timeline"] if e["kind"] == "session"]
    assert sessions and plan["energy_used"] <= plan["budget"]
    assert any(e["unit"]["uid"] in {"s:2", "s:8"} for e in sessions)  # accessibility sessions chosen
    for e in sessions:
        assert e["why"] and e["energy"]["total"] >= 0
    starts = [e["start_ms"] for e in plan["timeline"]]
    assert starts == sorted(starts)


def test_plan_without_interests_is_a_sampler(client):
    plan = client.post("/v1/plan", json={"day": DAY}).json()
    assert not plan["personalised"]
    assert any(e["unit"]["format"] == "keynote" for e in plan["timeline"] if e["kind"] == "session")


def test_plan_rejects_non_conference_day(client):
    r = client.post("/v1/plan", json={"day": "2030-01-01"})
    assert r.status_code == 422 and "not a conference day" in r.json()["detail"]


def test_plan_evaluate_keeps_exactly_the_chosen_sessions(client):
    # s:2 and s:3 run in parallel; s:7 is cancelled; s:9 is on another day; s:404 does not exist.
    body = {"day": DAY, "uids": ["s:8", "s:2", "s:3", "s:7", "s:9", "s:404"],
            "interests": {"item_ids": [1]}, "pinned_uids": ["s:8"]}
    plan = client.post("/v1/plan/evaluate", json=body).json()
    sessions = [e for e in plan["timeline"] if e["kind"] == "session"]
    assert {e["unit"]["uid"] for e in sessions} == {"s:2", "s:3", "s:7", "s:8"}  # nothing added or dropped
    assert [e["start_ms"] for e in sessions] == sorted(e["start_ms"] for e in sessions)
    assert any(w.startswith("Overlaps with") for e in sessions for w in e["warnings"])
    assert next(e for e in sessions if e["unit"]["uid"] == "s:7")["unit"]["status"] == "cancelled"
    assert next(e for e in sessions if e["unit"]["uid"] == "s:8")["pinned"]
    assert "2 saved sessions are no longer on this day of the programme." in plan["warnings"]
    assert plan["energy_used"] == sessions[-1]["energy"]["after"]
    assert plan["wildcard"] is None


def test_plan_evaluate_reports_an_exceeded_budget(client):
    body = {"day": DAY, "uids": ["s:1", "s:2", "s:4", "s:6"], "energy": {"level": "custom", "budget": 2}}
    plan = client.post("/v1/plan/evaluate", json=body).json()
    assert plan["energy_used"] > plan["budget"] and plan["energy_left"] == 0
    assert any("energy points" in w for w in plan["warnings"])
    assert client.post("/v1/plan/evaluate", json={"day": "2030-01-01", "uids": []}).status_code == 422


def _sessions(plan):
    return [e for e in plan["timeline"] if e["kind"] == "session"]


def test_checkin_replans_only_the_rest_of_the_day(client):
    base = {"day": DAY, "interests": {"item_ids": [1, 13]}, "energy": {"level": "high"}}
    first = _sessions(client.post("/v1/plan", json=base).json())
    assert len(first) >= 2
    at = first[1]["start_ms"] + 60_000  # during the second session
    kept = [e["unit"]["uid"] for e in first]
    body = {**base, "checkin": {"at_ms": at, "energy_left": 3, "kept_uids": kept}}
    plan = client.post("/v1/plan", json=body).json()
    got = _sessions(plan)
    uids = [e["unit"]["uid"] for e in got]
    # Sessions that had started stay; nothing new starts before the current one ends.
    assert uids[:2] == kept[:2]
    busy_until = max(e["end_ms"] for e in first[:2])
    assert all(e["start_ms"] >= busy_until for e in got[2:])
    assert plan["warnings"][0].startswith(("Re-planned from", "From "))
    assert plan["wildcard"] is None
    spent = got[1]["energy"]["after"]
    assert plan["budget"] == pytest.approx(spent + 3, abs=0.01)
    assert plan["energy_used"] <= plan["budget"] + 1e-9  # walking to the next session is counted


def test_checkin_with_no_energy_left_frees_the_rest_of_the_day(client):
    base = {"day": DAY, "interests": {"item_ids": [1]}}
    first = _sessions(client.post("/v1/plan", json=base).json())
    at = first[0]["start_ms"] + 60_000
    body = {**base, "checkin": {"at_ms": at, "energy_left": 0, "kept_uids": [e["unit"]["uid"] for e in first]}}
    plan = client.post("/v1/plan", json=body).json()
    assert [e["unit"]["uid"] for e in _sessions(plan)] == [first[0]["unit"]["uid"]]
    assert "rest of the day is free" in plan["warnings"][0]
    small = client.post("/v1/plan", json={**body, "checkin": {**body["checkin"], "energy_left": 0.5}}).json()
    assert small["warnings"][0].startswith("Nothing still ahead fits about 0.5 energy points")


def test_checkin_is_validated(client):
    bad = {"day": DAY, "checkin": {"at_ms": 0, "energy_left": 99, "kept_uids": []}}
    assert client.post("/v1/plan", json=bad).status_code == 422


def test_plan_check_detects_changes(client):
    body = {"stops": [
        {"uid": "s:2", "start_ms": 0, "end_ms": 1, "room_id": 3},
        {"uid": "s:7", "start_ms": 0, "end_ms": 1},
        {"uid": "s:404", "start_ms": 0, "end_ms": 1, "title": "Gone"},
    ]}
    kinds = {(c["uid"], c["kind"]) for c in client.post("/v1/plan/check", json=body).json()["changes"]}
    assert {("s:2", "time_changed"), ("s:2", "room_changed"), ("s:7", "cancelled"), ("s:404", "removed")} <= kinds


def test_ics_export(client):
    r = client.post("/v1/export/ics", json={"uids": ["s:2", "s:4"]})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert r.text.count("BEGIN:VEVENT") == 2


def test_now_with_time_travel(client):
    r = client.get("/v1/now", params={"at": "2027-05-10T10:45:00-04:00"}).json()
    assert {u["uid"] for u in r["happening_now"]} == {"s:2", "s:3"}
    assert {u["uid"] for u in r["up_next"]} >= {"s:4", "s:5"}


def test_guide(client):
    g = client.get("/v1/guide").json()
    assert {f["format"] for f in g["formats"]} >= {"papers", "posters", "keynote"}
    assert g["accessibility_url"] == "https://example.org/a11y"


def test_programme_bundle_etag(client):
    r = client.get("/v1/programme")
    assert r.status_code == 200 and len(r.json()["items"]) == 17
    again = client.get("/v1/programme", headers={"If-None-Match": r.headers["etag"]})
    assert again.status_code == 304


def test_vectors(client):
    r = client.get("/v1/vectors")
    count, dim = int(r.headers["x-attune-count"]), int(r.headers["x-attune-dim"])
    assert len(r.content) == count * dim
    assert len(client.get("/v1/vectors/index").json()["item_ids"]) == count


def test_updates_endpoint(client):
    assert client.get("/v1/updates").json()["revision"] == 1


def test_validation_errors_never_echo_input(client):
    secret = "my unpublished abstract about a secret project " * 200
    r = client.post("/v1/recommendations", json={"interests": {"text": secret}, "limit": 999})
    assert r.status_code == 422
    assert "secret project" not in r.text
    assert r.headers["content-type"].startswith("application/problem+json")


def test_body_limit(client):
    r = client.post("/v1/plan", content=b"{" + b" " * 70_000 + b"}", headers={"content-type": "application/json"})
    assert r.status_code == 413


def test_rate_limit(tmp_path, raw_feed):
    with make_client(tmp_path, raw_feed, rate_limit_per_minute=3) as c:
        wait_ready(c)
        codes = [c.get("/v1/days").status_code for _ in range(5)]
        assert codes[:3] == [200, 200, 200] and codes[-1] == 429
        assert c.get("/health").status_code == 200  # probes are exempt
