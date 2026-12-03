"""Use-cases that combine the intelligence and planning layers for the API."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import replace

import numpy as np

from attune.api import present
from attune.api import schemas as s
from attune.domain.formats import Format
from attune.domain.models import Unit
from attune.intelligence import recommend as rec
from attune.planner.energy import BUDGET_PRESETS, EnergyModel, EnergyPrefs
from attune.planner.planner import Candidate, PlanResult, evaluate_day, plan_day
from attune.snapshot import Snapshot

# Without any interests: "a taste of CHI" — shared moments plus the formats that show newcomers
# what the conference is like, each with a reason that teaches something.
_FORMAT_PRIOR = {
    Format.KEYNOTE: 1.0, Format.DEMOS: 0.7, Format.PANEL: 0.6, Format.POSTERS: 0.55, Format.MEETUP: 0.55,
    Format.ALTCHI: 0.5, Format.INVITED_TALK: 0.5, Format.AWARDS: 0.45, Format.PAPERS: 0.45,
    Format.LATE_BREAKING: 0.45, Format.SIG: 0.4, Format.COMPETITION: 0.35, Format.EVENT: 0.3,
}
_SAMPLER_REASON = {
    Format.KEYNOTE: "The whole conference meets here. A good way to start the day.",
    Format.DEMOS: "Try working prototypes yourself. One of the best ways to see what CHI is about.",
    Format.PANEL: "Experts discuss big questions on stage. Easy to follow: you mostly listen.",
    Format.POSTERS: "Short conversations with authors about their work. You can come and go.",
    Format.LATE_BREAKING: "New and in-progress work on posters. Authors are happy to explain.",
    Format.MEETUP: "An informal gathering. A good place to meet people with similar interests.",
    Format.PAPERS: "Several short research talks on one theme. You can enter or leave between talks.",
    Format.AWARDS: "Celebrates major contributions to the field. Usually calm.",
    Format.ALTCHI: "Provocative ideas and open discussion about how the field works.",
}


def recommendations(snap: Snapshot, body: s.RecommendIn) -> s.RecommendOut:
    i = body.interests
    profile, ignored = snap.build_profile(i.item_ids, i.topic_ids, i.text, i.avoid_item_ids)
    seen = set(i.item_ids) | set(body.exclude_item_ids) | set(i.avoid_item_ids)
    mask = snap.item_mask(formats=set(body.formats or []) or None, days=set(body.days or []) or None, exclude=seen)
    if profile.empty:
        return s.RecommendOut(recommendations=[], ignored=ignored)
    rows, scored = rec.recommend(snap.vectors, profile, mask, limit=body.limit, diversity=body.diversity)
    out = []
    for r in rows:
        iid = int(snap.item_ids[r])
        seed = profile.seeds[int(scored.nearest_seed[r])]
        topic = snap.topic_of(iid)
        out.append(s.Recommendation(
            item=present.item(snap, snap.programme.items[iid]), score=round(float(scored.scores[r]), 4),
            why=rec.explain(snap.item_terms[r], seed, topic.label if topic else None),
        ))
    return s.RecommendOut(recommendations=out, ignored=ignored)


def wildcard(snap: Snapshot, interests: s.InterestsIn, *, day: str | None, exclude: set[int], skip: int = 0) -> s.Recommendation | None:
    profile, _ = snap.build_profile(interests.item_ids, interests.topic_ids, interests.text, interests.avoid_item_ids)
    if profile.empty:
        return None
    exclude = exclude | set(interests.item_ids) | set(interests.avoid_item_ids)
    mask = snap.item_mask(days={day} if day else None, exclude=exclude)
    seed_topics = {int(snap.item_topic[snap.row_of[x]]) for x in interests.item_ids if x in snap.row_of}
    seed_topics |= set(t for t in interests.topic_ids if 0 <= t < len(snap.topics))
    if interests.text:
        q = snap.embed_text(interests.text[:5000], kind="document")
        if snap.topics:
            seed_topics.add(int(np.argmax(np.vstack([t.centroid for t in snap.topics]) @ q)))
    idx, pair = rec.wildcard(snap.vectors, profile, snap.item_topic, mask, exclude_topics=seed_topics, skip=skip)
    if idx is None or pair is None:
        return None
    iid = int(snap.item_ids[idx])
    topic = snap.topic_of(iid)
    a, b = profile.seeds[pair[0]], profile.seeds[pair[1]]
    score = float((snap.vectors[idx] @ profile.positives.T).max())
    return s.Recommendation(
        item=present.item(snap, snap.programme.items[iid]), score=round(score, 4),
        why=rec.explain_wildcard(topic.label if topic else None, a, b),
    )


def people_near(snap: Snapshot, body: s.PeopleIn) -> list[s.PersonOut]:
    i = body.interests
    profile, _ = snap.build_profile(i.item_ids, i.topic_ids, i.text, i.avoid_item_ids)
    if profile.empty:
        return []
    mask = snap.item_mask(exclude=set(i.item_ids))
    rows, scored = rec.recommend(snap.vectors, profile, mask, limit=60, diversity=0.2)
    by_person: dict[int, list[int]] = defaultdict(list)
    weight: dict[int, float] = defaultdict(float)
    for r in rows:
        it = snap.programme.items[int(snap.item_ids[r])]
        for a in it.authors[:12]:  # very long author lists: the first authors are most relevant
            by_person[a.person_id].append(it.id)
            weight[a.person_id] += float(scored.scores[r])
    ranked = sorted(by_person, key=lambda pid: (len(by_person[pid]) > 1, weight[pid]), reverse=True)[: body.limit]
    out = []
    for pid in ranked:
        items = [snap.programme.items[x] for x in by_person[pid]]
        author = next(a for a in items[0].authors if a.person_id == pid)
        why = (f"Presenting {len(items)} works close to your interests." if len(items) > 1
               else "Presenting work close to your interests.")
        out.append(s.PersonOut(person_id=pid, name=author.name, institution=author.institution,
                               items=[present.item(snap, x) for x in items[:3]], why=why))
    return out


def _unit_relevance(snap: Snapshot, units: list[Unit], profile: rec.Profile) -> tuple[np.ndarray, list[str]]:
    """Interest score for each attendable unit plus the one-line reason behind it."""
    if profile.empty:
        scores = np.array([_FORMAT_PRIOR.get(u.format, 0.2) for u in units])
        reasons = [_SAMPLER_REASON.get(u.format, "A good way to get a feel for CHI.") for u in units]
        return scores, reasons
    scored = rec.score(snap.vectors, profile)
    unit_scores, reasons = [], []
    for u in units:
        rows = [snap.row_of[i] for i in u.item_ids if i in snap.row_of]
        if rows:
            vals = scored.scores[rows]
            top = np.sort(vals)[::-1]
            if len(rows) > 8:
                # Big poster/demo sessions almost always contain *one* close match by chance:
                # judge them by their best few, not their single best.
                unit_scores.append(float(top[:3].mean()))
            else:
                unit_scores.append(0.75 * float(top[0]) + 0.25 * float(top[:3].mean()))
            best_row = rows[int(np.argmax(vals))]
            seed = profile.seeds[int(scored.nearest_seed[best_row])]
            topic = snap.topic_of(int(snap.item_ids[best_row]))
            why = rec.explain(snap.item_terms[best_row], seed, topic.label if topic else None)
            if len(rows) > 1:
                why = f"Includes “{_clip(snap.programme.items[int(snap.item_ids[best_row])].title, 80)}”. {why}"
            reasons.append(why)
        else:
            v = snap.unit_vectors[snap.unit_row[u.uid]]
            sims = profile.positives @ v
            unit_scores.append(float(0.75 * sims.max() + 0.25 * sims.mean()))
            reasons.append(rec.explain((), profile.seeds[int(np.argmax(sims))], None))
    return np.array(unit_scores), reasons


def _clip(text: str, n: int) -> str:
    """Shorten at a word boundary with an ellipsis, never mid-word."""
    if len(text) <= n:
        return text
    cut = text[: n - 1].rsplit(" ", 1)[0].rstrip(" ,;:–-")
    return f"{cut}…"


def _score_units(snap: Snapshot, units: list[Unit], profile: rec.Profile, selectivity: float, pinned: set[str]) -> list[Candidate]:
    """A candidate (with interest value and reason) for every unit, in the same order."""
    scores, reasons = _unit_relevance(snap, units, profile)
    # Personalised: only clearly relevant sessions qualify. Sampler: every format prior counts.
    floor = float(np.quantile(scores, selectivity)) if len(scores) and not profile.empty else 0.0
    top = float(scores.max()) if len(scores) else 0.0
    out = []
    for u, sc, why in zip(units, scores, reasons, strict=True):
        # Normalise within the day, then square: one excellent session should beat two mediocre
        # ones, otherwise the optimiser fills a tired person's day with filler.
        rel = max(0.0, float(sc) - floor) / max(top - floor, 1e-9)
        out.append(Candidate(u, round(10.0 * rel**2, 3), why, pinned=u.uid in pinned))
    return out


def _energy_model(snap: Snapshot, e: s.EnergyIn) -> EnergyModel:
    budget = e.budget if e.level == "custom" and e.budget else BUDGET_PRESETS.get(e.level, 10.0)
    return EnergyModel(snap.programme, EnergyPrefs(budget=budget, crowds=e.crowds, walking=e.walking, social=e.social))


def _day_units(snap: Snapshot, day: str) -> list[Unit]:
    return [u for u in snap.programme.units.values() if u.day == day and u.attendable and not u.is_remote]


def plan(snap: Snapshot, body: s.PlanIn) -> s.PlanOut:
    p = snap.programme
    i = body.interests
    profile, _ = snap.build_profile(i.item_ids, i.topic_ids, i.text, i.avoid_item_ids)
    formats = set(body.formats or [])
    excluded = set(body.excluded_uids)
    pinned = set(body.pinned_uids)
    units = [
        u for u in _day_units(snap, body.day)
        if u.uid not in excluded and (not formats or u.format in formats or u.uid in pinned)
    ]
    if body.checkin is not None:
        return _replan_rest_of_day(snap, body, profile, units, pinned)
    candidates = [c for c in _score_units(snap, units, profile, body.selectivity, pinned) if c.value > 0 or c.pinned]
    model = _energy_model(snap, body.energy)
    result = plan_day(candidates, model, rest_windows=p.rest_windows, keep_lunch_free=body.keep_lunch_free,
                      rest_every_min=body.rest_every_minutes)
    return _plan_out(snap, body.day, result, profile, i, include_wildcard=body.include_wildcard)


def _with_budget(model: EnergyModel, budget: float) -> EnergyModel:
    return EnergyModel(model.programme, replace(model.prefs, budget=budget))


def _replan_rest_of_day(snap: Snapshot, body: s.PlanIn, profile: rec.Profile, units: list[Unit],
                        pinned: set[str]) -> s.PlanOut:
    """A mid-day check-in. Sessions that have started stay as they are; the rest of the day is
    chosen again within the energy the person says they have left, then the whole day is
    accounted together so the numbers stay honest."""
    ck = body.checkin
    assert ck is not None
    p = snap.programme
    kept_units = [p.units[u] for u in dict.fromkeys(ck.kept_uids)
                  if u in p.units and p.units[u].day == body.day and p.units[u].start_ms < ck.at_ms]
    kept_ids = {u.uid for u in kept_units}
    # Nothing new may start before the session you are in now has ended.
    free_from = max([ck.at_ms, *(u.end_ms for u in kept_units)])
    unit_ids = {u.uid for u in units}
    scored = _score_units(snap, units + [u for u in kept_units if u.uid not in unit_ids], profile, body.selectivity, pinned)
    by_uid = {c.unit.uid: c for c in scored}
    kept = [by_uid[u.uid] for u in kept_units]
    future = [c for c in scored if c.unit.start_ms >= free_from and c.unit.uid not in kept_ids and (c.value > 0 or c.pinned)]

    base = _energy_model(snap, body.energy)
    spent = evaluate_day(kept, [], base, rest_windows=p.rest_windows, rest_every_min=body.rest_every_minutes).energy_used if kept else 0.0
    total = _with_budget(base, round(spent + ck.energy_left, 2))
    alternatives = [c for c in future if c.value > 0]
    warnings: list[str] = []
    chosen_future: list[Candidate] = []
    result = evaluate_day(kept, alternatives, total, rest_windows=p.rest_windows, rest_every_min=body.rest_every_minutes)
    # The walk from where you are to the next session is only known once the whole day is put
    # together, so tighten the budget for what is ahead until the full day fits.
    allowance = ck.energy_left
    for _ in range(4):
        if allowance < 0.25 or not future:
            break
        ahead = plan_day(future, _with_budget(base, allowance), rest_windows=p.rest_windows,
                         keep_lunch_free=body.keep_lunch_free, rest_every_min=body.rest_every_minutes)
        candidate = [by_uid[st.unit.uid] for st in ahead.stops]
        whole = evaluate_day(kept + candidate, alternatives, total, rest_windows=p.rest_windows,
                             rest_every_min=body.rest_every_minutes)
        if whole.energy_used <= total.prefs.budget + 1e-9 or not candidate:
            chosen_future, result = candidate, whole
            warnings = [w for w in ahead.warnings if not w.startswith("Nothing fits")]
            break
        allowance -= whole.energy_used - total.prefs.budget
    at = snap.fmt_time(ck.at_ms)
    if chosen_future:
        lead = f"Re-planned from {at} with about {ck.energy_left:g} energy points left."
    elif ck.energy_left >= 0.25 and future:
        lead = (f"Nothing still ahead fits about {ck.energy_left:g} energy points, so from {at} the rest of "
                "the day is free to recover.")
    else:
        lead = f"From {at} the rest of the day is free, so you can recover."
    result.warnings[:0] = [lead, *warnings]
    return _plan_out(snap, body.day, result, profile, body.interests, include_wildcard=False)


def evaluate(snap: Snapshot, body: s.EvaluateIn) -> s.PlanOut:
    """Exactly the sessions the person chose: same accounting as /plan, no optimisation."""
    p = snap.programme
    i = body.interests
    profile, _ = snap.build_profile(i.item_ids, i.topic_ids, i.text, i.avoid_item_ids)
    pinned = set(body.pinned_uids)
    wanted = list(dict.fromkeys(body.uids))
    # Chosen sessions stay even if cancelled or remote: the person should see what happened to them.
    chosen_units = [p.units[u] for u in wanted if u in p.units and p.units[u].day == body.day]
    pool = _day_units(snap, body.day)
    in_pool = {u.uid for u in pool}
    scored = _score_units(snap, pool + [u for u in chosen_units if u.uid not in in_pool], profile, 0.75, pinned)
    by_uid = {c.unit.uid: c for c in scored}
    chosen = [by_uid[u.uid] for u in chosen_units]
    alternatives = [c for c in scored if c.value > 0 and c.unit.uid in in_pool]
    result = evaluate_day(chosen, alternatives, _energy_model(snap, body.energy),
                          rest_windows=p.rest_windows, rest_every_min=body.rest_every_minutes)
    missing = len(wanted) - len(chosen_units)
    if missing:
        result.warnings.append(
            "1 saved session is no longer on this day of the programme." if missing == 1
            else f"{missing} saved sessions are no longer on this day of the programme.")
    return _plan_out(snap, body.day, result, profile, i, include_wildcard=False)


def _plan_out(snap: Snapshot, day: str, result: PlanResult, profile: rec.Profile, i: s.InterestsIn,
              *, include_wildcard: bool) -> s.PlanOut:
    budget = result.budget
    timeline: list[s.TimelineEntry] = []
    rests = list(result.rests)
    for stop in result.stops:
        while rests and rests[0][0] <= stop.unit.start_ms and rests[0][1] <= stop.unit.start_ms:
            a, b, label = rests.pop(0)
            timeline.append(s.TimelineEntry(kind="rest", start=snap.iso(a), end=snap.iso(b), start_ms=a, end_ms=b,
                                            minutes=(b - a) // 60_000, label=label))
        u = stop.unit
        timeline.append(s.TimelineEntry(
            kind="session", start=snap.iso(u.start_ms), end=snap.iso(u.end_ms), start_ms=u.start_ms,
            end_ms=u.end_ms, minutes=u.duration_min, unit=present.unit(snap, u), why=stop.reason,
            pinned=stop.pinned,
            energy=s.EnergyOut(base=stop.cost.base, crowd=stop.cost.crowd, social=stop.cost.social,
                               transition=stop.transition_cost, total=round(stop.cost.total + stop.transition_cost, 2),
                               after=stop.energy_after),
            walk=stop.walk, walk_label=present.WALK_LABELS.get(stop.walk) if stop.walk else None,
            warnings=stop.warnings,
            alternatives=[s.AlternativeOut(unit=present.unit(snap, au), energy=en, tags=tags)
                          for au, _, en, tags in stop.alternatives],
        ))
    for a, b, label in rests:
        timeline.append(s.TimelineEntry(kind="rest", start=snap.iso(a), end=snap.iso(b), start_ms=a, end_ms=b,
                                        minutes=(b - a) // 60_000, label=label))

    wild = None
    if include_wildcard and not profile.empty:
        in_plan = {iid for st in result.stops for iid in st.unit.item_ids}
        wild = wildcard(snap, i, day=day, exclude=in_plan)

    scheduled = sum(st.unit.duration_min for st in result.stops)
    span = (max(st.unit.end_ms for st in result.stops) - result.stops[0].unit.start_ms) // 60_000 if result.stops else 0
    return s.PlanOut(
        day=day, day_label=present.day_label(snap, day), budget=budget,
        energy_used=result.energy_used, energy_left=round(max(0.0, budget - result.energy_used), 2),
        summary=s.PlanSummary(
            sessions=len(result.stops),
            floor_changes=sum(1 for st in result.stops if st.walk and st.walk.value in ("other_floor", "other_building")),
            scheduled_minutes=scheduled, free_minutes=max(0, span - scheduled),
        ),
        timeline=timeline, wildcard=wild, warnings=result.warnings,
        unplaced=[present.unit_ref(snap, u) for u in result.unplaced_pins],
        personalised=not profile.empty, revision=snap.revision,
    )
