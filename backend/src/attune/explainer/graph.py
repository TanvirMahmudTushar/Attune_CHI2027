"""The explainer agent as a LangGraph state machine.

    read → digest → direct → check ─┬─► narrate → render → assemble
                       ▲            │
                       └── revise ◄─┘  (while issues remain, at most ``max_revisions`` times)

``check`` runs exact checks first (scene structure, safe LaTeX, every number traceable to the
paper) and only then asks the critic model, so cheap mistakes never cost a model call. Rendering
degrades rather than fails: a scene whose LaTeX will not compile is drawn as plain text, and a
scene that still will not draw becomes a list of its key points.
"""

from __future__ import annotations

import asyncio
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime

from attune.explainer import captions, checks, media
from attune.explainer.models import ExplainResult, Fact, Storyboard
from attune.explainer.pdf import Paper, PaperError, chunks, read_pdf
from attune.explainer.render import RenderError, scene_spec
from attune.explainer.tts import Speaker
from attune.explainer.writer import Writer, merge_facts
from attune.logging import get_logger

log = get_logger("explainer.graph")

LEAD_S = 0.5   # picture before the voice starts
TAIL_S = 1.2   # after the voice, including the fade-out
OPENING_CHARS = 4000

Progress = Callable[[str, float, str], None]
RenderFn = Callable[[dict, Path, str], Path]


@dataclass
class Deps:
    writer: Writer
    speaker: Speaker
    render: RenderFn
    workdir: Path
    progress: Progress
    max_pages: int = 60
    max_chars: int = 90_000
    max_revisions: int = 2
    render_workers: int = 2
    font: str = ""
    ffmpeg: str = "ffmpeg"
    ffprobe: str = "ffprobe"
    keep_intermediate: bool = False


class State(TypedDict, total=False):
    pdf: str
    paper: Paper
    facts: list[Fact]
    storyboard: Storyboard
    issues: list[str]
    revisions: int
    audio: list[tuple[str, float]]
    videos: list[str]
    result: ExplainResult


async def read(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    d.progress("read", 0.02, "Reading the paper")
    pdf = Path(state["pdf"])
    try:
        paper = await asyncio.to_thread(read_pdf, pdf, max_pages=d.max_pages, max_chars=d.max_chars)
    finally:
        pdf.unlink(missing_ok=True)  # the upload is not kept a moment longer than needed
    note = " (long paper: the first part is used)" if paper.truncated else ""
    d.progress("read", 0.06, f"Read {paper.pages} pages{note}")
    return {"paper": paper}


async def digest(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    paper = state["paper"]
    parts = chunks(paper.text)
    d.progress("digest", 0.08, f"Finding the key ideas in {len(parts)} parts of the paper")
    notes = await d.writer.digest(parts, paper.title_hint)
    facts = merge_facts(notes)
    if len(facts) < 3:
        raise PaperError("Not enough could be understood from this PDF to explain it. Is it a research paper?")
    d.progress("digest", 0.3, f"Found {len(facts)} key points")
    return {"facts": facts}


async def direct(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    paper = state["paper"]
    issues = state.get("issues") or []
    revising = bool(issues and state.get("storyboard"))
    d.progress("direct", 0.33 if not revising else 0.4, "Revising the storyboard" if revising else "Writing the storyboard")
    sb = await d.writer.direct(paper.title_hint, paper.text[:OPENING_CHARS], state["facts"],
                               previous=state.get("storyboard") if revising else None, feedback=issues or None)
    return {"storyboard": sb}


async def check(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    sb, paper = state["storyboard"], state["paper"]
    d.progress("check", 0.42, f"Checking {len(sb.scenes)} scenes against the paper")
    issues = checks.problems(sb, paper.text)
    if not issues:
        review = await d.writer.review(paper.text[:OPENING_CHARS], state["facts"], sb)
        issues = [] if review.approved else review.issues[:8]
    revisions = state.get("revisions", 0) + 1
    if issues and revisions <= d.max_revisions:
        d.progress("check", 0.45, f"Found {len(issues)} thing{'s' if len(issues) != 1 else ''} to fix")
    return {"issues": issues, "revisions": revisions}


def after_check(state: State, runtime: Runtime[Deps]) -> str:
    return "direct" if state.get("issues") and state.get("revisions", 0) <= runtime.context.max_revisions else "narrate"


async def narrate(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    sb = checks.sanitize(state["storyboard"])
    if not sb.scenes:
        raise PaperError("The storyboard came out empty. Please try again.")
    audio: list[tuple[str, float]] = []
    for i, sc in enumerate(sb.scenes):
        d.progress("narrate", 0.5 + 0.1 * i / len(sb.scenes), f"Recording narration {i + 1} of {len(sb.scenes)}")
        out = d.workdir / f"voice_{i:02d}.wav"
        seconds = await asyncio.to_thread(d.speaker.speak, sc.narration, out)
        audio.append((str(out), seconds))
    return {"storyboard": sb, "audio": audio}


async def render(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    sb = state["storyboard"]
    total = len(sb.scenes)
    gate = asyncio.Semaphore(max(1, d.render_workers))
    done = 0
    d.progress("render", 0.6, f"Animating {total} scenes")

    async def one(i: int) -> str:
        nonlocal done
        sc, (_, speech) = sb.scenes[i], state["audio"][i]
        timing = {"index": i, "total": total, "title": sb.title, "lead": LEAD_S, "speech": speech,
                  "length": LEAD_S + speech + TAIL_S, "font": d.font}
        attempts = [scene_spec(sc, **timing), scene_spec(sc, **timing, plain=True)]
        if sc.kind not in ("bullets", "title"):
            attempts.append(scene_spec(checks.as_bullets(sc), **timing, plain=True))
        async with gate:
            for n, spec in enumerate(attempts):
                if n and spec == attempts[n - 1]:
                    continue
                try:
                    path = await asyncio.to_thread(d.render, spec, d.workdir, f"scene_{i:02d}")
                    break
                except RenderError as exc:
                    log.warning("scene %d attempt %d did not render: %s", i, n + 1, exc)
            else:
                raise RenderError(f"scene {i} could not be animated")
        done += 1
        d.progress("render", 0.6 + 0.32 * done / total, f"Animated {done} of {total} scenes")
        return str(path)

    videos = await asyncio.gather(*[one(i) for i in range(total)])
    return {"videos": list(videos)}


async def assemble(state: State, runtime: Runtime[Deps]) -> State:
    d = runtime.context
    sb = state["storyboard"]
    d.progress("assemble", 0.93, "Putting the video together")

    def work() -> ExplainResult:
        timings: list[captions.Timing] = []
        segments: list[Path] = []
        at = 0.0
        for i, (video, (audio, speech)) in enumerate(zip(state["videos"], state["audio"], strict=True)):
            length = media.probe_seconds(Path(video), d.ffprobe)
            seg = d.workdir / f"segment_{i:02d}.mp4"
            media.mux_scene(Path(video), Path(audio), seg, lead=LEAD_S, length=length, ffmpeg=d.ffmpeg)
            segments.append(seg)
            timings.append(captions.Timing(start=at, lead=LEAD_S, speech=speech, length=length))
            at += length
        final = d.workdir / "explainer.mp4"
        media.concat(segments, final, ffmpeg=d.ffmpeg)
        (d.workdir / "captions.vtt").write_text(captions.webvtt(sb.scenes, timings), encoding="utf-8")
        result = ExplainResult(title=sb.title, duration=round(media.probe_seconds(final, d.ffprobe), 2),
                               chapters=captions.chapters(sb.scenes, timings))
        if not d.keep_intermediate:
            for p in d.workdir.iterdir():
                if p.name not in ("explainer.mp4", "captions.vtt"):
                    shutil.rmtree(p, ignore_errors=True) if p.is_dir() else p.unlink(missing_ok=True)
        return result

    result = await asyncio.to_thread(work)
    d.progress("assemble", 1.0, "Ready to watch")
    return {"result": result}


def build_graph():
    g = StateGraph(State, context_schema=Deps)
    for name, fn in (("read", read), ("digest", digest), ("direct", direct), ("check", check),
                     ("narrate", narrate), ("render", render), ("assemble", assemble)):
        g.add_node(name, fn)
    g.add_edge(START, "read")
    g.add_edge("read", "digest")
    g.add_edge("digest", "direct")
    g.add_edge("direct", "check")
    g.add_conditional_edges("check", after_check, {"direct": "direct", "narrate": "narrate"})
    g.add_edge("narrate", "render")
    g.add_edge("render", "assemble")
    g.add_edge("assemble", END)
    return g.compile()


async def explain(pdf: Path, deps: Deps) -> ExplainResult:
    state = await build_graph().ainvoke({"pdf": str(pdf), "revisions": 0}, context=deps, config={"recursion_limit": 40})
    return state["result"]
