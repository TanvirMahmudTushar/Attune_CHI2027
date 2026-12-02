"""Session formats: classification, plain-language explanations and energy defaults.

Upstream content-type names drift every year ("Interactivity" in 2025, "Interactive Demos" in 2026;
"Keynotes" vs "Plenary and Keynote"; "Remote Paper"...). We map them to a small stable vocabulary so
that everything else — energy costs, the first-timer guide, filters — stays consistent.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from enum import StrEnum


class Format(StrEnum):
    KEYNOTE = "keynote"
    PAPERS = "papers"
    JOURNAL = "journal"
    CASE_STUDY = "case_study"
    ALTCHI = "altchi"
    INVITED_TALK = "invited_talk"
    LATE_BREAKING = "late_breaking"
    POSTERS = "posters"
    DEMOS = "demos"
    VIDEO = "video"
    WORKSHOP = "workshop"
    COURSE = "course"
    PANEL = "panel"
    SIG = "sig"
    MEETUP = "meetup"
    MENTORING = "mentoring"
    COMPETITION = "competition"
    AWARDS = "awards"
    EVENT = "event"
    BREAK = "break"
    OTHER = "other"


# Order matters: first match wins.
_RULES: tuple[tuple[re.Pattern[str], Format], ...] = tuple(
    (re.compile(pattern, re.IGNORECASE), fmt)
    for pattern, fmt in (
        (r"keynote|plenary", Format.KEYNOTE),
        (r"\bbreak\b|lunch|coffee", Format.BREAK),
        (r"award", Format.AWARDS),
        (r"workshop", Format.WORKSHOP),
        (r"course", Format.COURSE),
        (r"panel", Format.PANEL),
        (r"meet[\s-]?up", Format.MEETUP),
        (r"\bsigs?\b|special interest", Format.SIG),
        (r"doctoral|mentoring|consortium", Format.MENTORING),
        (r"competition", Format.COMPETITION),
        (r"late[\s-]?breaking|\blbw\b", Format.LATE_BREAKING),
        (r"poster", Format.POSTERS),
        (r"interactiv|demo", Format.DEMOS),
        (r"video", Format.VIDEO),
        (r"journal|tochi", Format.JOURNAL),
        (r"case stud", Format.CASE_STUDY),
        (r"alt\.?\s?chi", Format.ALTCHI),
        (r"invited", Format.INVITED_TALK),
        (r"paper", Format.PAPERS),
        (r"event|global|town\s?hall|reception|job fair|gathering", Format.EVENT),
    )
)

_REMOTE = re.compile(r"\bremote\b|\bonline\b|\bvirtual\b", re.IGNORECASE)


def classify(type_name: str | None, fallback: Format = Format.OTHER) -> Format:
    if not type_name:
        return fallback
    for pattern, fmt in _RULES:
        if pattern.search(type_name):
            return fmt
    return fallback


def is_remote(type_name: str | None) -> bool:
    return bool(type_name and _REMOTE.search(type_name))


@dataclass(frozen=True, slots=True)
class FormatInfo:
    label: str
    what: str  # one or two plain-language sentences, no jargon, no idioms
    tip: str
    base_energy: float  # energy points per 90 minutes, before crowd/walking/social modifiers
    social: bool  # does it mostly involve talking to people?
    standing: bool  # mostly standing / walking around?


FORMAT_INFO: dict[Format, FormatInfo] = {
    Format.KEYNOTE: FormatInfo(
        "Keynote", "A talk for the whole conference by an invited speaker, in the largest hall.",
        "Arrive early for an aisle seat if you may need to leave.", 2.0, False, False),
    Format.PAPERS: FormatInfo(
        "Paper session", "Several short talks (about 10–15 minutes each) by authors of research papers on one theme. Questions follow each talk.",
        "You can enter or leave between talks. This is normal at CHI.", 3.0, False, False),
    Format.JOURNAL: FormatInfo(
        "Journal paper", "A talk about a paper published in a journal (for example ACM TOCHI), presented inside a paper session.",
        "It works like any other talk in the session.", 3.0, False, False),
    Format.CASE_STUDY: FormatInfo(
        "Case study", "A talk about design or research work done in practice, often in industry.",
        "Good for learning how methods work outside academia.", 3.0, False, False),
    Format.ALTCHI: FormatInfo(
        "alt.chi", "Unusual, provocative or experimental papers that question how the field works. Discussion is a big part of it.",
        "Expect debate. You are welcome to join in or just listen.", 3.0, False, False),
    Format.INVITED_TALK: FormatInfo(
        "Invited talk", "A longer talk by a speaker the organisers invited.",
        "Usually less crowded than keynotes.", 2.5, False, False),
    Format.LATE_BREAKING: FormatInfo(
        "Late-Breaking Work", "Early or in-progress research shown on posters. Authors stand by their posters to talk with you.",
        "Short conversations are fine. You do not need to stay long at one poster.", 3.0, True, True),
    Format.POSTERS: FormatInfo(
        "Posters", "Research shown on large printed posters in a hall. Authors stand by their posters to explain and answer questions.",
        "Poster halls are often loud and busy. Quieter times are usually at the start and end.", 3.0, True, True),
    Format.DEMOS: FormatInfo(
        "Interactive demos", "Working prototypes you can try yourself, with the people who built them.",
        "Halls can be loud. It is fine to watch before you try.", 3.0, True, True),
    Format.VIDEO: FormatInfo(
        "Video showcase", "Short videos about research projects, shown on screens or online.",
        "You can often watch these later online.", 1.5, False, False),
    Format.WORKSHOP: FormatInfo(
        "Workshop", "A half-day or full-day meeting of a small group on one topic. Most workshops need you to apply and be accepted in advance.",
        "Check if a workshop is 'open door' before you go.", 2.0, True, False),
    Format.COURSE: FormatInfo(
        "Course", "A taught class on a method or skill. Courses often need separate registration.",
        "Check registration before you plan to attend.", 3.0, False, False),
    Format.PANEL: FormatInfo(
        "Panel", "A discussion between several experts on stage, with questions from the audience.",
        "Easy to attend: you mostly listen.", 2.0, False, False),
    Format.SIG: FormatInfo(
        "Special Interest Group (SIG)", "An open discussion for people who care about one topic. Anyone can join and speak.",
        "A good place to meet people in your area.", 2.5, True, False),
    Format.MEETUP: FormatInfo(
        "Meet-up", "An informal gathering for a community or topic. Mostly conversation.",
        "You can arrive late or leave early.", 3.0, True, True),
    Format.MENTORING: FormatInfo(
        "Mentoring / Doctoral Consortium", "Sessions where students get feedback and advice from senior researchers. Often by application only.",
        "Check if it is open to everyone.", 3.0, True, False),
    Format.COMPETITION: FormatInfo(
        "Student competition", "Students present their work and compete for an award, judged by experts.",
        "Supporting students here is very welcome.", 2.5, False, False),
    Format.AWARDS: FormatInfo(
        "Awards", "A ceremony or talk recognising major contributions to the field.",
        "Usually calm: you mostly listen.", 1.5, False, False),
    Format.EVENT: FormatInfo(
        "Event", "A gathering such as a town hall, reception, job fair or community meeting.",
        "Check the description: some events are by invitation only.", 2.5, True, True),
    Format.BREAK: FormatInfo(
        "Break", "Time between sessions for coffee, food and rest.",
        "Breaks are part of the conference. Resting is a good use of them.", 0.0, False, False),
    Format.OTHER: FormatInfo(
        "Other", "A session that does not fit the usual formats.",
        "Open the details to learn more.", 2.5, False, False),
}
