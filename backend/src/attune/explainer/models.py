"""The data the agent writes and the renderer reads.

The schemas double as the model's instructions: field descriptions are sent to gpt-oss-120b with
each structured-output call, so they say exactly what belongs in each field.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

FactKind = Literal["problem", "method", "result", "definition", "limitation", "context"]
SceneKind = Literal["title", "bullets", "equation", "chart", "flow", "number", "compare", "quote", "summary"]

SCENE_KINDS: tuple[str, ...] = SceneKind.__args__  # type: ignore[attr-defined]


class Fact(BaseModel):
    kind: FactKind = Field(description="What sort of statement this is.")
    text: str = Field(description="One self-contained statement in plain English. Keep numbers exactly as the paper prints them.")
    quote: str = Field("", description="A short verbatim phrase from the paper that supports the statement, if there is one.")


class ChunkNotes(BaseModel):
    """Notes on one part of a paper."""

    facts: list[Fact] = Field(
        default_factory=list,
        description="The 3 to 10 most important statements in this part: the problem, the approach, "
                    "concrete results with their numbers, key definitions or equations, and limitations. "
                    "Skip references, acknowledgements and boilerplate.",
    )


class Bar(BaseModel):
    label: str = Field(description="Short bar label, at most 3 words.")
    value: float = Field(description="The number for this bar, exactly as reported in the paper.")


class Scene(BaseModel):
    """One shot of the video: what is shown, and what the narrator says over it."""

    kind: SceneKind = Field(
        description="The visual. title: the paper's title and the question it answers (first scene only). "
                    "bullets: 2 to 4 short points. equation: one key formula. chart: a bar chart of reported numbers. "
                    "flow: the steps of a method, in order. number: one headline figure. compare: two things side by side. "
                    "quote: one striking sentence from the paper. summary: the takeaways (last scene only).",
    )
    heading: str = Field(description="On-screen heading, at most 7 words.")
    narration: str = Field(
        description="What the narrator says while this scene is shown: 2 to 5 plain spoken sentences, 30 to 90 words. "
                    "Explain to a curious newcomer, no unexplained jargon, no markdown, no LaTeX, no citations.",
    )
    points: list[str] = Field(
        default_factory=list,
        description="bullets and summary: 2 to 4 phrases of at most 8 words. flow: 2 to 5 step names of at most 4 words. "
                    "compare: the left side's points. Empty for other kinds.",
    )
    points_b: list[str] = Field(default_factory=list, description="compare only: the right side's points.")
    label_a: str = Field("", description="compare only: name of the left side, at most 3 words.")
    label_b: str = Field("", description="compare only: name of the right side, at most 3 words.")
    equation: str = Field("", description="equation only: one LaTeX math expression without $ delimiters, as in the paper.")
    caption: str = Field("", description="equation and number: one short line shown under the visual, at most 12 words. "
                                         "quote: the quoted sentence itself, verbatim from the paper, at most 30 words.")
    value: str = Field("", description="number only: the headline figure as printed in the paper, e.g. '37%' or '2.4×'.")
    bars: list[Bar] = Field(default_factory=list, description="chart only: 2 to 6 bars, values taken from the paper.")
    unit: str = Field("", description="chart only: the unit of the bar values, e.g. '% accuracy' or 'ms'.")
    evidence: str = Field("", description="Where in the paper this comes from: a section name or a short quote. Not shown.")


class Storyboard(BaseModel):
    """A 2 to 4 minute explainer video of a research paper."""

    title: str = Field(description="The paper's title, as printed.")
    scenes: list[Scene] = Field(
        description="5 to 8 scenes in order: a title scene that poses the question, the problem, the key idea "
                    "or method, the most important results, what it means or its limits, and a summary scene.",
    )


class Review(BaseModel):
    approved: bool = Field(description="True only if the storyboard is accurate, clear and ready to animate.")
    issues: list[str] = Field(
        default_factory=list,
        description="Concrete, fixable problems, each naming the scene number: claims or numbers the notes do not "
                    "support, jargon left unexplained, a missing key result, a visual that does not fit its scene.",
    )


class Chapter(BaseModel):
    index: int
    heading: str
    start: float
    end: float
    narration: str


class ExplainResult(BaseModel):
    title: str
    duration: float
    chapters: list[Chapter]
