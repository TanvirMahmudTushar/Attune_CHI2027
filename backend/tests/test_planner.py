import itertools
import math
import random

import pytest

from attune.domain.formats import Format
from attune.domain.models import Status, Unit, UnitKind
from attune.planner.energy import EnergyModel, EnergyPrefs, Sensitivity, WalkTier, walk_tier
from attune.planner.planner import Candidate, Q, evaluate_day, plan_day


def _candidates(snap, day="2027-05-10", value=1.0):
    return [Candidate(u, value, "test") for u in snap.programme.units.values() if u.day == day and u.attendable]


def _no_overlaps(stops):
    for a, b in itertools.pairwise(stops):
        assert a.unit.end_ms <= b.unit.start_ms


def test_plan_respects_budget_and_time(snap):
    model = EnergyModel(snap.programme, EnergyPrefs(budget=10))
    result = plan_day(_candidates(snap), model, rest_windows=snap.programme.rest_windows)
    assert result.stops
    assert result.energy_used <= 10 + 1e-6
    _no_overlaps(result.stops)


def test_lunch_stays_free_and_cancelled_never_planned(snap):
    model = EnergyModel(snap.programme, EnergyPrefs(budget=30))
    result = plan_day(_candidates(snap), model, rest_windows=snap.programme.rest_windows, keep_lunch_free=True)
    lunch = next(w for w in snap.programme.rest_windows if w.kind == "lunch")
    for st in result.stops:
        assert not (st.unit.start_ms < lunch.end_ms and lunch.start_ms < st.unit.end_ms)
        assert st.unit.status is not Status.CANCELLED
        assert not st.unit.invitation_only


def test_lower_energy_means_lighter_day(snap):
    heavy = plan_day(_candidates(snap), EnergyModel(snap.programme, EnergyPrefs(budget=14)), rest_windows=())
    light = plan_day(_candidates(snap), EnergyModel(snap.programme, EnergyPrefs(budget=4)), rest_windows=())
    assert len(light.stops) < len(heavy.stops)
    assert light.energy_used <= 4


def test_pinned_session_is_included(snap):
    cands = [Candidate(c.unit, c.value, c.reason, pinned=(c.unit.uid == "s:6")) for c in _candidates(snap, value=0.1)]
    result = plan_day(cands, EnergyModel(snap.programme, EnergyPrefs(budget=10)), rest_windows=())
    assert "s:6" in [s.unit.uid for s in result.stops]


def test_impossible_pin_is_reported(snap):
    cands = [Candidate(c.unit, 1.0, "", pinned=True) for c in _candidates(snap)]
    result = plan_day(cands, EnergyModel(snap.programme, EnergyPrefs(budget=2)), rest_windows=())
    assert result.unplaced_pins and result.warnings


def test_sensitivity_changes_costs(snap):
    posters = snap.programme.units["s:6"]
    calm = EnergyModel(snap.programme, EnergyPrefs(crowds=Sensitivity.LOW)).unit_cost(posters)[0]
    sensitive = EnergyModel(snap.programme, EnergyPrefs(crowds=Sensitivity.HIGH)).unit_cost(posters)[0]
    assert sensitive.total > calm.total


def test_walk_tiers(snap):
    p = snap.programme
    assert walk_tier(1, 1, p) is WalkTier.SAME_ROOM
    assert walk_tier(1, 2, p) is WalkTier.SAME_FLOOR
    assert walk_tier(1, 3, p) is WalkTier.OTHER_FLOOR
    assert walk_tier(1, 4, p) is WalkTier.OTHER_BUILDING
    assert walk_tier(1, None, p) is WalkTier.UNKNOWN


# ---- optimality: compare the DP with exhaustive search on random instances --------------------------
def _brute_force(cands, model, budget):
    best = 0.0
    order = sorted(cands, key=lambda c: c.unit.start_ms)
    for r in range(1, len(order) + 1):
        for combo in itertools.combinations(order, r):
            if any(a.unit.end_ms > b.unit.start_ms for a, b in itertools.pairwise(combo)):
                continue
            used, prev = 0, None
            for c in combo:
                t = model.transition(prev, c.unit)[0] if prev else 0.0
                used += max(0, math.ceil((model.unit_cost(c.unit)[0].total + t) * Q - 1e-9))
                prev = c.unit
            if used <= int(budget * Q + 1e-9):
                best = max(best, sum(c.value for c in combo))
    return best


@pytest.mark.parametrize("seed", range(40))
def test_dp_matches_brute_force(snap, seed):
    rng = random.Random(seed)
    rooms = list(snap.programme.rooms)
    base = 1_800_000_000_000
    units = []
    for k in range(rng.randint(3, 8)):
        start = base + rng.randint(0, 16) * 30 * 60_000
        units.append(Unit(
            uid=f"s:{k}", id=k, kind=UnitKind.SESSION, title=f"u{k}", description="",
            format=rng.choice([Format.PAPERS, Format.POSTERS, Format.PANEL, Format.KEYNOTE]), type_name="",
            start_ms=start, end_ms=start + rng.choice([30, 60, 90]) * 60_000, day="d", room_id=rng.choice(rooms),
            item_ids=(), chair_ids=(), status=Status.SCHEDULED, status_note=None, invitation_only=False, is_remote=False,
        ))
    cands = [Candidate(u, round(rng.uniform(0.1, 5), 2), "") for u in units]
    budget = rng.choice([3, 5, 8, 12])
    model = EnergyModel(snap.programme, EnergyPrefs(budget=budget))
    result = plan_day(cands, model, rest_windows=())
    assert sum(s.value for s in result.stops) == pytest.approx(_brute_force(cands, model, budget))


def test_rest_labels_are_honest():
    from attune.domain.models import RestWindow
    from attune.planner.planner import rest_label

    h = 3_600_000
    windows = (RestWindow(1 * h, int(1.5 * h), "break"), RestWindow(3 * h, int(4.5 * h), "lunch"))
    assert rest_label(1 * h, int(1.5 * h), windows) == "Coffee break"
    assert rest_label(3 * h, int(4.5 * h), windows) == "Lunch"
    assert rest_label(1 * h, int(4.5 * h), windows) == "Free time, including lunch"
    assert rest_label(5 * h, 6 * h, windows) == "Free time: rest or explore"


def test_one_excellent_session_beats_two_mediocre(snap):
    """Regression: with a squared, day-normalised value the optimiser must not fill a tired
    person's day with filler (values mirror services.plan's transformation)."""
    units = {u.uid: u for u in snap.programme.units.values()}
    best = Candidate(units["s:3"], 10.0 * 1.0**2, "")  # morning, Hall A (busy)
    meh1 = Candidate(units["s:2"], 10.0 * 0.5**2, "")  # overlaps best
    meh2 = Candidate(units["s:4"], 10.0 * 0.5**2, "")
    model = EnergyModel(snap.programme, EnergyPrefs(budget=5))
    result = plan_day([best, meh1, meh2], model, rest_windows=())
    assert "s:3" in [s.unit.uid for s in result.stops]


def test_repeated_exhibits_are_visited_once_but_workshop_parts_are_not(snap):
    import dataclasses

    posters = snap.programme.units["s:6"]
    later = dataclasses.replace(posters, uid="s:6b", start_ms=posters.end_ms + 3_600_000, end_ms=posters.end_ms + 9_000_000)
    workshop_am = dataclasses.replace(posters, uid="w:1", format=Format.WORKSHOP, start_ms=posters.start_ms - 20_000_000,
                                      end_ms=posters.start_ms - 15_000_000)
    workshop_pm = dataclasses.replace(workshop_am, uid="w:2", start_ms=posters.start_ms - 14_000_000,
                                      end_ms=posters.start_ms - 9_000_000)
    cands = [Candidate(u, 5.0, "") for u in (posters, later, workshop_am, workshop_pm)]
    result = plan_day(cands, EnergyModel(snap.programme, EnergyPrefs(budget=30)), rest_windows=())
    uids = [s.unit.uid for s in result.stops]
    assert sum(u in ("s:6", "s:6b") for u in uids) == 1
    assert {"w:1", "w:2"} <= set(uids)


def test_evaluate_matches_the_optimiser_on_its_own_plan(snap):
    cands = _candidates(snap)
    model = EnergyModel(snap.programme, EnergyPrefs(budget=10))
    planned = plan_day(cands, model, rest_windows=snap.programme.rest_windows)
    chosen = [c for c in cands if c.unit.uid in {st.unit.uid for st in planned.stops}]
    evaluated = evaluate_day(list(reversed(chosen)), cands, model, rest_windows=snap.programme.rest_windows)
    assert [st.unit.uid for st in evaluated.stops] == [st.unit.uid for st in planned.stops]
    assert evaluated.energy_used == planned.energy_used
    assert [st.energy_after for st in evaluated.stops] == [st.energy_after for st in planned.stops]
    assert not evaluated.warnings
