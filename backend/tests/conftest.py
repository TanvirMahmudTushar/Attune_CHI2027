"""Shared fixtures: a tiny, hand-built feed in the native export format, seeded with edge cases."""

from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from attune.config import Settings
from attune.engine import Engine
from attune.feed.client import VersionInfo
from attune.intelligence.embedder import LexicalEmbedder
from attune.main import create_app
from attune.snapshot import Snapshot, build_snapshot

TZ = ZoneInfo("America/New_York")


def ms(day: int, hhmm: str) -> int:
    h, m = map(int, hhmm.split(":"))
    return int(datetime(2027, 5, 10 + day, h, m, tzinfo=TZ).timestamp() * 1000)


ABSTRACTS = {
    "acc": "Screen reader users who are blind or have low vision face barriers when navigating complex interfaces. We study accessibility of mobile apps with blind participants and propose accessible navigation for screen reader users.",
    "vr": "Virtual reality headsets create presence through immersive avatars. We study embodiment and presence in virtual reality, comparing avatar realism and its effect on immersion in shared virtual environments.",
    "health": "Mental health apps aim to reduce stress and anxiety. We study how people track stress and mood with wearable sensors and how mental health self-tracking supports wellbeing and therapy.",
    "ai": "Large language model chatbots answer questions conversationally. We study trust in LLM chatbots, hallucination, and how conversational agents explain their answers to users seeking advice.",
    "kids": "Children learn programming in classrooms with teachers. We study how children and teachers use tangible programming kits for computational thinking education in primary school classrooms.",
}


def build_feed() -> dict[str, Any]:
    types = [
        {"id": 1, "name": "Paper", "duration": 12}, {"id": 2, "name": "Plenary and Keynote", "duration": 60},
        {"id": 3, "name": "Posters", "duration": 90}, {"id": 4, "name": "Break", "duration": 30},
        {"id": 5, "name": "Event", "duration": 0}, {"id": 6, "name": "Meet-Ups", "duration": 90},
    ]
    people = [
        {"id": 100 + i, "firstName": f, "lastName": last, "middleInitial": "", "affiliations": []}
        for i, (f, last) in enumerate([
            ("Zoë", "Müller"), ("太郎", "山田"), ("Amina", "Haddad"), ("Liam", "Chen"), ("Sofia", "Rossi"),
            ("Kwame", "Mensah"), ("Priya", "Nair"), ("Diego", "Alvarez"), ("Hana", "Kim"), ("Omar", "Farouk"),
        ])
    ]

    def content(cid: int, topic: str, title: str, sessions: list[int], authors: list[int], *, type_id: int = 1, extra: str = "") -> dict[str, Any]:
        return {
            "id": cid, "typeId": type_id, "title": title, "isBreak": False, "trackId": 1, "tags": [],
            "keywords": [], "sessionIds": sessions, "eventIds": [], "recognitionIds": [],
            "abstract": f"{ABSTRACTS[topic]} {extra}".strip(),
            "authors": [{"personId": a, "affiliations": [{"institution": "Carnegie Mellon University", "country": "United States"}]} for a in authors],
            "addons": {"doi": {"url": f"https://doi.org/10.1145/{cid}"}},
        }

    contents = [
        content(1, "acc", "Accessible Navigation for Screen Reader Users", [2], [100, 102]),
        content(2, "acc", "Blind Users and Mobile App Barriers &amp;amp; Fixes", [2], [102, 103], extra="We ran a study with $n=68$ participants."),
        content(3, "vr", "Avatar Realism and Presence in Virtual Reality", [3], [104]),
        content(4, "vr", "Shared Virtual Environments — Embodiment", [3], [105]),
        content(5, "health", "Stress Tracking with Wearables", [4], [106]),
        content(6, "health", "Mood Self-Tracking &mdash; Therapy Support", [4], [107]),
        content(7, "ai", "Trust in LLM Chatbots", [5], [108]),
        content(8, "ai", "How Conversational Agents Explain Answers", [5], [109, 100]),
        content(9, "acc", "Low Vision Accessibility Posters", [6], [101], type_id=3),
        content(10, "vr", "Immersion Demo Poster", [6], [103], type_id=3),
        content(11, "health", "Wellbeing Poster", [6], [104], type_id=3),
        content(12, "kids", "Tangible Programming Kits for Children", [7], [105]),
        content(13, "acc", "Screen Reader Shortcuts Study", [8], [100]),
        content(14, "kids", "Teachers and Computational Thinking", [8], [106]),
        content(15, "kids", "Classroom Programming for Children 子供", [9], [101]),
        content(16, "ai", "LLM Advice for Students", [9], [107]),
        content(17, "vr", "Keynote: The Future of Presence", [1], [108], type_id=2),
        {"id": 99, "typeId": 4, "title": "Lunch", "isBreak": True, "sessionIds": [10], "eventIds": [], "authors": []},
    ]
    slots = [
        {"id": 1, "type": "SESSION", "startDate": ms(0, "09:00"), "endDate": ms(0, "10:00")},
        {"id": 2, "type": "BREAK", "startDate": ms(0, "10:00"), "endDate": ms(0, "10:30")},
        {"id": 3, "type": "SESSION", "startDate": ms(0, "10:30"), "endDate": ms(0, "12:00")},
        {"id": 4, "type": "LUNCH", "startDate": ms(0, "12:00"), "endDate": ms(0, "13:30")},
        {"id": 5, "type": "SESSION", "startDate": ms(0, "13:30"), "endDate": ms(0, "15:00")},
        {"id": 6, "type": "BREAK", "startDate": ms(0, "15:00"), "endDate": ms(0, "15:30")},
        {"id": 7, "type": "SESSION", "startDate": ms(0, "15:30"), "endDate": ms(0, "17:00")},
        {"id": 8, "type": "SESSION", "startDate": ms(1, "09:00"), "endDate": ms(1, "10:30")},
    ]

    def session(sid: int, name: str, type_id: int, room: int | None, slot: int, contents_: list[int], **extra: Any) -> dict[str, Any]:
        return {"id": sid, "name": name, "isParallelPresentation": False, "typeId": type_id, "roomId": room,
                "chairIds": [109], "contentIds": contents_, "timeSlotId": slot, **extra}

    sessions = [
        session(1, "Opening Keynote", 2, 3, 1, [17]),
        session(2, "Accessibility I", 1, 1, 3, [1, 2]),
        session(3, "Virtual Worlds", 1, 3, 3, [3, 4]),
        session(4, "Wellbeing", 1, 2, 5, [5, 6]),
        session(5, "Chatbots", 1, 4, 5, [7, 8]),
        session(6, "Poster Session A", 3, 5, 7, [9, 10, 11]),
        session(7, "[CANCELLED] Kids & Code", 1, 1, 7, [12], addons={"cancelled": True, "cancelledReason": "Speaker withdrew"}),
        session(8, "Accessibility II", 1, 2, 7, [13, 14]),
        session(9, "Education", 1, None, 8, [15, 16]),
        session(10, "Lunch", 4, None, 4, [99]),
        session(11, "Orphan session without slot", 1, 1, 999, []),
    ]
    events = [
        {"id": 50, "name": "Welcome Reception", "typeId": 5, "roomId": 3, "chairIds": [], "contentIds": [],
         "startDate": ms(0, "18:00"), "endDate": ms(0, "20:00"), "presenterIds": [], "description": "Food and drinks for everyone."},
        {"id": 51, "name": "Mentors Lunch (invitation only)", "typeId": 5, "roomId": 2, "chairIds": [], "contentIds": [],
         "startDate": ms(0, "12:00"), "endDate": ms(0, "13:00"), "presenterIds": []},
    ]
    return {
        "schemeVersion": "7",
        "cc_licence": "CC BY-NC-SA 4.0",
        "conference": {"id": 2027, "shortName": "CHI", "name": "CHI 2027", "fullName": "ACM CHI 2027", "year": 2027,
                       "startDate": ms(0, "00:00"), "endDate": ms(1, "23:59"), "timeZoneName": "America/New_York",
                       "timeZoneOffset": -240, "location": "Pittsburgh", "accessibilityFaqUrl": "https://example.org/a11y"},
        "floors": [
            {"id": 1, "name": "1. Convention Center - Level 1", "roomIds": [1, 2], "mapImageUrl": None},
            {"id": 2, "name": "2. Convention Center - Level 2", "roomIds": [3]},
            {"id": 3, "name": "3. Hotel - Ballroom", "roomIds": [4]},
        ],
        "rooms": [
            {"id": 1, "name": "Room 101", "capacity": 100}, {"id": 2, "name": "Room 102", "capacity": 400},
            {"id": 3, "name": "Hall A", "capacity": 1200}, {"id": 4, "name": "Ballroom", "capacity": 0},
            {"id": 5, "name": "Exhibit Hall", "capacity": 100000},
        ],
        "contentTypes": types, "timeSlots": slots, "sessions": sessions, "events": events,
        "contents": contents, "people": people, "recognitions": [],
    }


@pytest.fixture(scope="session")
def raw_feed() -> dict[str, Any]:
    return build_feed()


@pytest.fixture(scope="session")
def snap(raw_feed: dict[str, Any]) -> Snapshot:
    return build_snapshot(raw_feed, VersionInfo("test", 1, None, None, None), LexicalEmbedder(), None, source="test")


def make_settings(tmp: Path, **overrides: Any) -> Settings:
    defaults: dict[str, Any] = {"edition": "test", "offline": True, "embedder": "lexical", "cache_dir": tmp,
                                "enable_docs": True, "rate_limit_per_minute": 10_000}
    return Settings(**{**defaults, **overrides})


def make_client(tmp: Path, raw: dict[str, Any], **overrides: Any) -> TestClient:
    settings = make_settings(tmp, **overrides)
    settings.feeds_dir.mkdir(parents=True, exist_ok=True)
    (settings.feeds_dir / "test.json").write_text(json.dumps(raw), encoding="utf-8")
    (settings.feeds_dir / "test.version.json").write_text(json.dumps({"edition": "test", "revision": 1}), encoding="utf-8")
    app = create_app(settings, engine=Engine(settings, embedder=LexicalEmbedder()))
    return TestClient(app)


def wait_ready(client: TestClient, timeout: float = 60) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if client.get("/ready").status_code == 200:
            return
        time.sleep(0.05)
    raise AssertionError("engine never became ready")


@pytest.fixture(scope="session")
def client(tmp_path_factory: pytest.TempPathFactory, raw_feed: dict[str, Any]):
    with make_client(tmp_path_factory.mktemp("attune"), raw_feed) as c:
        wait_ready(c)
        yield c
