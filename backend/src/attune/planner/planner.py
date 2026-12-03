"""Energy-constrained optimal day planning.

Problem: choose non-overlapping sessions for one day that maximise total interest, subject to a
total energy budget, where energy depends on *each session* and on the *transition* between
consecutive sessions (walking distance, back-to-back strain, recovery in gaps).

This is weighted interval scheduling with a knapsack constraint and pairwise transition costs.
We solve it exactly with dynamic programming over (last session, energy used) with energy discretised
to quarter points: O(n² · B) where n ≤ ~80 candidates/day and B = budget × 4 — milliseconds.
"""

from __future__ import annotations

import bisect
import itertools
import math
from dataclasses import dataclass, field

import numpy as np

from attune.domain.formats import Format
from attune.domain.models import Crowd, RestWindow, Status, Unit
from attune.planner.energy import Cost, EnergyModel, WalkTier

Q = 4  # energy quantum: quarter points
PIN_BONUS = 1_000.0


@dataclass(frozen=True, slots=True)
class Candidate:
    unit: Unit
    value: float  # ≥ 0 interest value
    reason: str
    pinned: bool = False


@dataclass(slots=True)
class PlannedStop:
    unit: Unit
    value: float
    reason: str
    pinned: bool
    cost: Cost
    crowd: Crowd
    transition_cost: float
    walk: WalkTier | None
    gap_before_min: int | None
    energy_after: float
    warnings: list[str] = field(default_factory=list)
    alternatives: list[tuple[Unit, float, float, list[str]]] = field(default_factory=list)


@dataclass(slots=True)
class PlanResult:
    stops: list[PlannedStop]
    rests: list[tuple[int, int, str]]  # (start_ms, end_ms, label)
    energy_used: float
    budget: float
    warnings: list[str]
    unplaced_pins: list[Unit]


def _overlaps(a: Unit, start: int, end: int) -> bool:
    return a.start_ms < end and start < a.end_ms


_EXHIBITS = {Format.POSTERS, Format.DEMOS, Format.LATE_BREAKING, Format.VIDEO}


def _is_repeat(a: Unit, b: Unit) -> bool:
    """Two slots of the same exhibit (real feeds: same title, ~95% the same posters).
    Workshops/courses spanning several slots are continuations, never repeats."""
    if a.format not in _EXHIBITS or b.format not in _EXHIBITS:
        return False
    if a.title.casefold() == b.title.casefold():
        return True
    sa, sb = set(a.item_ids), set(b.item_ids)
    return bool(sa and sb) and len(sa & sb) / len(sa | sb) >= 0.5


def _solve(pool: list[Candidate], model: EnergyModel, B: int) -> list[int]:
    """Exact DP over (last session, energy used). ``pool`` must be sorted by end time."""
    n = len(pool)
    unit_costs = [model.unit_cost(c.unit)[0].total for c in pool]
    q_cost = [max(0, math.ceil(cost * Q - 1e-9)) for cost in unit_costs]
    values = np.array([c.value + (PIN_BONUS if c.pinned else 0.0) for c in pool], dtype=np.float64)
    ends = [c.unit.end_ms for c in pool]

    NEG = -np.inf
    best = np.full((n, B + 1), NEG)
    pred = np.full((n, B + 1), -1, dtype=np.int32)
    trans_q: dict[tuple[int, int], int] = {}

    for i, cand in enumerate(pool):
        # Start a day with session i...
        row = np.full(B + 1, NEG)
        if q_cost[i] <= B:
            row[q_cost[i]:] = 0.0
        row_pred = np.full(B + 1, -1, dtype=np.int32)
        # ...or arrive from an earlier compatible session j (ended before i starts).
        for j in range(bisect.bisect_right(ends, cand.unit.start_ms)):
            if pool[j].unit.end_ms > cand.unit.start_ms or j == i:
                continue
            t, _, _ = model.transition(pool[j].unit, cand.unit)
            c = max(0, math.ceil((unit_costs[i] + t) * Q - 1e-9))
            trans_q[(j, i)] = c
            if c > B:
                continue
            shifted = np.full(B + 1, NEG)
            shifted[c:] = best[j, : B + 1 - c]
            better = shifted > row
            row = np.where(better, shifted, row)
            row_pred = np.where(better, j, row_pred)
        best[i] = row + values[i]
        pred[i] = row_pred

    stops: list[int] = []
    if n and np.isfinite(best[:, B]).any():
        i, b = int(np.argmax(best[:, B])), B
        while i != -1:
            stops.append(i)
            j = int(pred[i, b])
            b -= trans_q[(j, i)] if j != -1 else q_cost[i]
            i = j
        stops.reverse()
    return stops


def rest_label(start: int, end: int, rest_windows: tuple[RestWindow, ...]) -> str:
    """Name a gap honestly: a 3-hour gap is not a 'coffee break'."""
    gap = end - start
    inside = [w for w in rest_windows if w.start_ms < end and start < w.end_ms]
    lunch = next((w for w in inside if w.kind == "lunch"), None)
    if lunch is not None:
        return "Lunch" if gap <= (lunch.end_ms - lunch.start_ms) + 30 * 60_000 else "Free time, including lunch"
    if inside and gap <= 50 * 60_000:
        return "Coffee break"
    return "Free time: rest or explore"


def plan_day(
    candidates: list[Candidate],
    model: EnergyModel,
    *,
    rest_windows: tuple[RestWindow, ...],
    keep_lunch_free: bool = True,
    rest_every_min: int | None = 150,
    max_candidates: int = 90,
) -> PlanResult:
    budget = model.prefs.budget
    lunches = [w for w in rest_windows if w.kind == "lunch"]

    pool = [
        c for c in candidates
        if c.pinned or not (keep_lunch_free and any(_overlaps(c.unit, w.start_ms, w.end_ms) for w in lunches))
    ]
    pool = sorted(pool, key=lambda c: (c.pinned, c.value), reverse=True)[:max_candidates]
    B = math.floor(budget * Q + 1e-9)

    # Exhibits (posters, demos) often run in several slots with the same items: one visit is
    # enough. Solve, drop the weaker repeat, re-solve — converges in a couple of rounds.
    for _ in range(8):
        pool.sort(key=lambda c: (c.unit.end_ms, c.unit.start_ms))
        stops_idx = _solve(pool, model, B)
        drop: set[str] = set()
        for x, k in enumerate(stops_idx):
            for other in stops_idx[:x]:
                if not _is_repeat(pool[k].unit, pool[other].unit):
                    continue
                weaker = k if (pool[k].value, -pool[k].unit.start_ms) <= (pool[other].value, -pool[other].unit.start_ms) else other
                if not pool[weaker].pinned:
                    drop.add(pool[weaker].unit.uid)
        if not drop:
            break
        pool = [c for c in pool if c.unit.uid not in drop]

    chosen = [pool[i] for i in stops_idx]
    stops, rests, used = _assemble(chosen, candidates, model, rest_windows=rest_windows, rest_every_min=rest_every_min)

    warnings: list[str] = []
    chosen_uids = {c.unit.uid for c in chosen}
    unplaced = [c.unit for c in pool if c.pinned and c.unit.uid not in chosen_uids]
    unplaced += [c.unit for c in candidates if c.pinned and c.unit.uid not in {p.unit.uid for p in pool}]
    if unplaced:
        warnings.append("Some sessions you saved did not fit your energy budget or overlap each other.")
    if not stops and candidates:
        warnings.append("Nothing fits this budget. Try a higher energy level or fewer constraints.")
    return PlanResult(stops, rests, round(used, 2), budget, warnings, unplaced)


def evaluate_day(
    chosen: list[Candidate],
    candidates: list[Candidate],
    model: EnergyModel,
    *,
    rest_windows: tuple[RestWindow, ...],
    rest_every_min: int | None = 150,
) -> PlanResult:
    """Account for exactly the sessions the person chose (after they edit a plan by hand).

    Nothing is optimised away: overlaps and an exceeded budget are reported, not fixed, because
    the person decides. CHI attendees often hop between parallel sessions on purpose."""
    budget = model.prefs.budget
    ordered = sorted(chosen, key=lambda c: (c.unit.start_ms, c.unit.end_ms))
    stops, rests, used = _assemble(ordered, candidates, model, rest_windows=rest_windows,
                                   rest_every_min=rest_every_min, report_overlaps=True)
    warnings: list[str] = []
    if used > budget + 1e-9:
        warnings.append(f"This plan uses about {used:g} of your {budget:g} energy points. "
                        "A rest or a calmer option would help.")
    return PlanResult(stops, rests, round(used, 2), budget, warnings, [])


def _assemble(
    chosen: list[Candidate],
    candidates: list[Candidate],
    model: EnergyModel,
    *,
    rest_windows: tuple[RestWindow, ...],
    rest_every_min: int | None,
    report_overlaps: bool = False,
) -> tuple[list[PlannedStop], list[tuple[int, int, str]], float]:
    """Turn chosen sessions (in time order) into stops with honest, user-facing accounting:
    energy breakdowns, warnings, calmer/closer alternatives and labelled free time."""
    stops: list[PlannedStop] = []
    used = 0.0
    prev: Unit | None = None
    stretch_start: int | None = None
    for cand in chosen:
        cost, crowd = model.unit_cost(cand.unit)
        t, tier, gap = model.transition(prev, cand.unit)
        used = max(0.0, used + cost.total + t)
        stop = PlannedStop(cand.unit, cand.value, cand.reason, cand.pinned, cost, crowd, t, tier, gap, round(used, 2))
        if report_overlaps and prev is not None and cand.unit.start_ms < prev.end_ms:
            stop.warnings.append(f"Overlaps with “{_short(prev.title)}”.")
        if tier in (WalkTier.OTHER_FLOOR, WalkTier.OTHER_BUILDING) and gap is not None and 0 <= gap < 10:
            stop.warnings.append(
                "Different building, little time to get there." if tier is WalkTier.OTHER_BUILDING
                else "Different floor, little time to get there.")
        if prev is not None and crowd is Crowd.BUSY and stops[-1].crowd is Crowd.BUSY:
            stop.warnings.append("Two busy sessions in a row.")
        if cand.unit.status is Status.RELOCATED or cand.unit.status is Status.RESCHEDULED:
            stop.warnings.append(cand.unit.status_note or "This session has changed.")
        if stretch_start is None or (gap is not None and gap >= 20):
            stretch_start = cand.unit.start_ms
        if rest_every_min and (cand.unit.end_ms - stretch_start) / 60_000 > rest_every_min:
            stop.warnings.append(f"More than {rest_every_min // 60}h {rest_every_min % 60:02d}m without a real break.".replace(" 00m", ""))
        stops.append(stop)
        prev = cand.unit

    # Alternatives: same time, ranked by interest; flag calmer / closer options.
    chosen_uids = {c.unit.uid for c in chosen}
    for k, stop in enumerate(stops):
        before = stops[k - 1].unit if k else None
        options = []
        for c in candidates:
            if c.unit.uid in chosen_uids or not _overlaps(c.unit, stop.unit.start_ms, stop.unit.end_ms):
                continue
            cost, crowd = model.unit_cost(c.unit)
            t, tier, _ = model.transition(before, c.unit)
            tags = []
            if cost.total + t < stop.cost.total + stop.transition_cost - 0.2:
                tags.append("less tiring")
            if crowd is Crowd.CALM and stop.crowd is not Crowd.CALM:
                tags.append("calmer")
            if tier is WalkTier.SAME_ROOM and stop.walk not in (None, WalkTier.SAME_ROOM):
                tags.append("no walking")
            options.append((c.unit, c.value, round(cost.total + t, 2), tags))
        options.sort(key=lambda o: (bool(o[3]), o[1]), reverse=True)
        stop.alternatives = options[:2]

    # Free time between stops: label it as rest (lunch / break / free).
    rests: list[tuple[int, int, str]] = []
    for a, b in itertools.pairwise(stops):
        start, end = a.unit.end_ms, b.unit.start_ms
        if end - start >= 30 * 60_000:
            rests.append((start, end, rest_label(start, end, rest_windows)))
    return stops, rests, used


def _short(title: str, n: int = 60) -> str:
    return title if len(title) <= n else title[: n - 1].rstrip() + "…"
