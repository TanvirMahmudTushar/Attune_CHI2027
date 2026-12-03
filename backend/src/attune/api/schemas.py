"""Public API contract. Every input is bounded; every output is plain, display-ready data."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from attune.domain.formats import Format
from attune.domain.models import Crowd, Status, UnitKind
from attune.planner.energy import Sensitivity, WalkTier

DATE = r"^\d{4}-\d{2}-\d{2}$"


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---- shared building blocks ----------------------------------------------------------------------
class FloorOut(Model):
    id: int
    name: str
    order: int
    building: str
    map_url: str | None


class RoomOut(Model):
    id: int
    name: str
    capacity: int | None
    floor: FloorOut | None


class TopicRef(Model):
    id: int
    label: str


class UnitRef(Model):
    uid: str
    title: str
    day: str
    start_ms: int
    end_ms: int
    time_label: str
    room: str | None
    status: Status


class UnitOut(Model):
    uid: str = Field(examples=["s:214944"])
    kind: UnitKind
    title: str
    format: Format
    format_label: str
    type_name: str
    start: str = Field(description="ISO-8601 in the conference time zone")
    end: str
    start_ms: int
    end_ms: int
    day: str
    time_label: str = Field(examples=["Tue 14 Apr · 10:30–11:45"])
    duration_min: int
    room: RoomOut | None
    crowd: Crowd
    status: Status
    status_note: str | None
    invitation_only: bool
    is_remote: bool
    item_count: int


class AuthorOut(Model):
    person_id: int
    name: str
    institution: str | None
    country: str | None


class ItemOut(Model):
    id: int
    title: str
    format: Format
    format_label: str
    type_name: str
    authors_short: str = Field(examples=["Ada Lovelace, Alan Turing and 3 others"])
    award: str | None
    doi_url: str | None
    video_url: str | None
    topic: TopicRef | None
    keyphrases: list[str]
    sessions: list[UnitRef]


class ItemDetail(ItemOut):
    abstract: str
    authors: list[AuthorOut]


class UnitDetail(UnitOut):
    description: str
    chairs: list[str]
    items: list[ItemOut]


# ---- meta -------------------------------------------------------------------------------------------
class ConferenceOut(Model):
    name: str
    full_name: str
    year: int
    timezone: str
    location: str
    start: str
    end: str
    days: list[str]
    accessibility_url: str | None
    url: str | None


class MetaOut(Model):
    service: str
    version: str
    state: str
    edition: str
    revision: int | None
    generated_at: str | None
    source: str
    built_at: str
    conference: ConferenceOut
    counts: dict[str, int]
    intelligence: dict[str, object]
    data_quality: dict[str, int]
    now: str
    simulated_now: bool
    privacy: list[str]
    attribution: str


class DayOut(Model):
    date: str
    label: str
    sessions: int
    items: int


# ---- discovery ------------------------------------------------------------------------------------------
class TopicOut(Model):
    id: int
    label: str
    terms: list[str]
    size: int
    examples: list[ItemOut]


class SearchOut(Model):
    query: str
    items: list[ItemOut]
    sessions: list[UnitOut]


class InterestsIn(Model):
    """What the person told us they care about. Used for this request only — never stored."""

    item_ids: list[int] = Field(default_factory=list, max_length=50, description="Papers/talks they liked")
    topic_ids: list[int] = Field(default_factory=list, max_length=20)
    text: str | None = Field(None, max_length=5000, description="Optional free text, e.g. their own abstract")
    avoid_item_ids: list[int] = Field(default_factory=list, max_length=100, description="'Less like this'")


class RecommendIn(Model):
    interests: InterestsIn
    formats: list[Format] | None = Field(None, max_length=21)
    days: list[str] | None = Field(None, max_length=10)
    exclude_item_ids: list[int] = Field(default_factory=list, max_length=500)
    diversity: float = Field(0.3, ge=0, le=1, description="0 = closest matches, 1 = widest spread")
    limit: int = Field(20, ge=1, le=50)

    @field_validator("days")
    @classmethod
    def _dates(cls, v: list[str] | None) -> list[str] | None:
        import re

        if v and not all(re.match(DATE, d) for d in v):
            raise ValueError("days must be YYYY-MM-DD")
        return v


class Recommendation(Model):
    item: ItemOut
    score: float
    why: str


class RecommendOut(Model):
    recommendations: list[Recommendation]
    ignored: list[str]


class WildcardIn(Model):
    interests: InterestsIn
    day: str | None = Field(None, pattern=DATE)
    exclude_item_ids: list[int] = Field(default_factory=list, max_length=500)
    skip: int = Field(0, ge=0, le=20, description="0 = best wildcard; 1, 2... = 'show me another'")


class WildcardOut(Model):
    item: ItemOut | None
    why: str | None


class PeopleIn(Model):
    interests: InterestsIn
    limit: int = Field(12, ge=1, le=30)


class PersonOut(Model):
    person_id: int
    name: str
    institution: str | None
    items: list[ItemOut]
    why: str


# ---- planning -----------------------------------------------------------------------------------------------
class EnergyIn(Model):
    level: Literal["low", "medium", "high", "custom"] = "medium"
    budget: float | None = Field(None, ge=1, le=30, description="Used when level = custom")
    crowds: Sensitivity = Sensitivity.NORMAL
    walking: Sensitivity = Sensitivity.NORMAL
    social: Sensitivity = Sensitivity.NORMAL


class CheckinIn(Model):
    """"How much energy do you have left?" during the day: re-plan the rest of it."""

    at_ms: int = Field(ge=0, description="Conference time of the check-in (epoch ms)")
    energy_left: float = Field(ge=0, le=30, description="Points the person feels they have left today")
    kept_uids: list[Annotated[str, Field(max_length=32)]] = Field(
        default_factory=list, max_length=40, description="Sessions in today's plan; those already started stay")


class PlanIn(Model):
    day: str = Field(pattern=DATE)
    interests: InterestsIn = Field(default_factory=InterestsIn)
    energy: EnergyIn = Field(default_factory=EnergyIn)
    keep_lunch_free: bool = True
    rest_every_minutes: int | None = Field(150, ge=60, le=480)
    pinned_uids: list[str] = Field(default_factory=list, max_length=30, description="Must-go sessions")
    excluded_uids: list[str] = Field(default_factory=list, max_length=300)
    formats: list[Format] | None = Field(None, max_length=21)
    selectivity: float = Field(0.75, ge=0, le=0.95, description="Higher = only strong matches; more free time")
    include_wildcard: bool = True
    checkin: CheckinIn | None = Field(None, description="Re-plan only the rest of the day from a check-in")


class EvaluateIn(Model):
    """A plan the person edited by hand: account for exactly these sessions, choose nothing."""

    day: str = Field(pattern=DATE)
    uids: list[Annotated[str, Field(max_length=32)]] = Field(max_length=40, description="Sessions in the plan, any order")
    interests: InterestsIn = Field(default_factory=InterestsIn)
    energy: EnergyIn = Field(default_factory=EnergyIn)
    rest_every_minutes: int | None = Field(150, ge=60, le=480)
    pinned_uids: list[Annotated[str, Field(max_length=32)]] = Field(default_factory=list, max_length=40)


class EnergyOut(Model):
    base: float
    crowd: float
    social: float
    transition: float
    total: float
    after: float = Field(description="Energy used so far today, after this session")


class AlternativeOut(Model):
    unit: UnitOut
    energy: float
    tags: list[str]


class TimelineEntry(Model):
    kind: Literal["session", "rest"]
    start: str
    end: str
    start_ms: int
    end_ms: int
    minutes: int
    unit: UnitOut | None = None
    why: str | None = None
    pinned: bool = False
    energy: EnergyOut | None = None
    walk: WalkTier | None = None
    walk_label: str | None = None
    warnings: list[str] = Field(default_factory=list)
    alternatives: list[AlternativeOut] = Field(default_factory=list)
    label: str | None = None


class PlanSummary(Model):
    sessions: int
    floor_changes: int
    scheduled_minutes: int
    free_minutes: int


class PlanOut(Model):
    day: str
    day_label: str
    budget: float
    energy_used: float
    energy_left: float
    summary: PlanSummary
    timeline: list[TimelineEntry]
    wildcard: Recommendation | None
    warnings: list[str]
    unplaced: list[UnitRef]
    personalised: bool
    revision: int | None


class PlanStopIn(Model):
    uid: str = Field(max_length=32)
    start_ms: int
    end_ms: int
    room_id: int | None = None
    title: str | None = Field(None, max_length=500)


class PlanCheckIn(Model):
    stops: list[PlanStopIn] = Field(max_length=100)


class ChangeOut(Model):
    uid: str
    kind: str
    title: str
    message: str


class PlanCheckOut(Model):
    revision: int | None
    changes: list[ChangeOut]


class IcsIn(Model):
    uids: list[str] = Field(min_length=1, max_length=200)


class UpdatesOut(Model):
    revision: int | None
    events: list[dict[str, object]]


# ---- guide --------------------------------------------------------------------------------------------------
class FormatGuide(Model):
    format: Format
    label: str
    what: str
    tip: str
    energy_per_90min: float
    social: bool
    standing: bool


class GuideSection(Model):
    id: str
    title: str
    body: list[str]


class GuideOut(Model):
    formats: list[FormatGuide]
    sections: list[GuideSection]
    accessibility_url: str | None
    attribution: str


class NowOut(Model):
    now: str
    happening_now: list[UnitOut]
    up_next: list[UnitOut]
    next_break: TimelineEntry | None


# ---- paper explainer -----------------------------------------------------------------------------
class ExplainerStage(Model):
    id: str
    label: str


class ExplainerStatusOut(Model):
    enabled: bool
    reason: str | None = Field(None, description="Why it is off, when it is")
    model: str
    max_mb: int
    max_pages: int
    ttl_minutes: int
    stages: list[ExplainerStage]


class ExplainerChapterOut(Model):
    index: int
    heading: str
    start: float
    end: float
    narration: str


class ExplainerJobOut(Model):
    id: str
    state: Literal["queued", "running", "done", "failed"]
    stage: str
    progress: float = Field(ge=0, le=1)
    message: str
    error: str | None
    title: str | None = None
    duration: float | None = None
    chapters: list[ExplainerChapterOut] = []
    video_url: str | None = None
    captions_url: str | None = None
    expires_in_s: int | None = Field(None, description="Seconds until the video is deleted, once it is ready")
