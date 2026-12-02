"""Run against the real cached feeds (sandbox + CHI 2026) when present: the sandbox is designed to
break conference apps, so this is the robustness gate before submission."""

import json
from pathlib import Path

import pytest

from pace.api import schemas as s
from pace.config import BACKEND_ROOT
from pace.feed.client import VersionInfo
from pace.intelligence.embedder import LexicalEmbedder
from pace.services import plan
from pace.snapshot import build_snapshot

FEEDS = BACKEND_ROOT / ".cache" / "feeds"


def _load(edition: str):
    path = FEEDS / f"{edition}.json"
    if not path.exists():
        pytest.skip(f"{path} not cached (run: pace fetch --edition {edition})")
    return json.loads(Path(path).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def sandbox():
    return build_snapshot(_load("sandbox"), VersionInfo("sandbox", 0, None, None, None), LexicalEmbedder(), None, source="test")


@pytest.mark.live
def test_sandbox_edge_cases(sandbox):
    p = sandbox.programme
    assert p.quality["cancelled_units"] == 1
    assert any(len(i.authors) >= 45 for i in p.items.values())
    assert all("&amp;" not in i.title and "&quot;" not in i.abstract for i in p.items.values())
    assert any("悟り" in i.title for i in p.items.values())


@pytest.mark.live
def test_sandbox_every_day_plans(sandbox):
    for day in sandbox.programme.days:
        some = [int(x) for x in sandbox.item_ids[:3]]
        out = plan(sandbox, s.PlanIn(day=day, interests=s.InterestsIn(item_ids=some)))
        assert out.energy_used <= out.budget
        assert all(e.unit.status.value != "cancelled" for e in out.timeline if e.unit)
