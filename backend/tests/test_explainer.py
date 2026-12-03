"""Paper explainer: exact checks, captions, PDF text, the agent graph (with a fake model and
renderer) and the API. Nothing here calls Groq or needs OpenGL."""

from __future__ import annotations

import asyncio
import shutil
import subprocess
import time
from pathlib import Path

import pytest

from attune.config import Settings
from attune.explainer import captions, checks
from attune.explainer.jobs import ExplainerService, Job, _Quota, friendly_error
from attune.explainer.models import (
    Bar,
    Chapter,
    ChunkNotes,
    ExplainResult,
    Fact,
    Review,
    Scene,
    Storyboard,
)
from attune.explainer.pdf import PaperError, chunks, clean, drop_references, looks_like_pdf
from attune.explainer.tts import SilentSpeaker, speakable
from attune.explainer.writer import merge_facts
from tests.conftest import make_client, wait_ready

HAS_FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))

PAPER_LINES = [
    "Gentle Nudges: Helping People Take Breaks at Conferences",
    "Abstract. Long conference days drain attention. We built Attune, a planner that schedules rest.",
    "In a field study with 1,200 attendees, planned breaks raised self-reported energy by 18.5 percent.",
    "Participants who followed the plan attended 3 more sessions on average and reported less fatigue.",
    "1 Introduction",
    *[f"Paragraph {i}: attending many talks back to back is tiring, and people rarely plan recovery time." for i in range(30)],
    "2 Method",
    "We model energy as a budget. Each session costs energy based on crowd size and walking distance.",
    "A dynamic program picks the sessions that fit the budget with the highest interest score.",
    "3 Results",
    "Accuracy of the energy model was 87.5 on held-out days, compared with 61.2 for a fixed-cost baseline.",
    "4 Limitations",
    "The study ran at a single conference and relied on self-report.",
    "References",
    "[1] A. Author. Something about rest. 2020.",
]


def make_pdf(lines: list[str]) -> bytes:
    """A small, valid one-page PDF with real text (Helvetica, one line per entry)."""
    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    content = "BT /F1 9 Tf 40 780 Td 11 TL " + " ".join(f"({esc(line)}) Tj T*" for line in lines) + " ET"
    objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = b"%PDF-1.4\n"
    offsets = []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return out


NARRATION = ("Conference days are long, and attention runs out. This paper asks a simple question: "
             "what if your schedule planned your rest as carefully as your talks?")


def scene(kind: str = "bullets", **kw) -> Scene:
    defaults = {"heading": "A heading", "narration": NARRATION, "points": ["One point", "Another point"]}
    return Scene(kind=kind, **{**defaults, **kw})


def good_storyboard() -> Storyboard:
    return Storyboard(title="Gentle Nudges", scenes=[
        scene("title", heading="Can a planner give you energy?", points=[]),
        scene("bullets"),
        scene("flow", points=["Budget energy", "Score sessions", "Pick the best"]),
        scene("chart", bars=[Bar(label="Energy model", value=87.5), Bar(label="Fixed cost", value=61.2)], unit="accuracy", points=[]),
        scene("number", value="18.5%", caption="more energy with planned breaks", points=[]),
        scene("summary", points=["Plan rest", "It works"]),
    ])


# --- exact checks --------------------------------------------------------------------------------

@pytest.mark.parametrize("expr", [
    r"\mathrm{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V",
    r"E = mc^2",
    r"\sum_{i=1}^{n} x_i \leq \alpha \cdot n",
    r"p(y \mid x) = \prod_t p(y_t \mid y_{<t}, x)",
])
def test_safe_latex_accepts_plain_math(expr):
    assert checks.safe_latex(expr)


@pytest.mark.parametrize("expr", [
    r"\input{/etc/passwd}", r"\include{secrets}", r"\write18{rm -rf /}", r"\immediate\write18{ls}",
    r"\def\x{1}", r"\catcode`\^=7", r"^^5cinput{x}", r"\usepackage{shellesc}", r"\openin1=x", r"\csname input\endcsname",
    r"$x$", r"x % comment", r"\frac{a}{b", r"a}{b", r"\text{ok} \special{x}", "",
])
def test_safe_latex_rejects_anything_risky_or_broken(expr):
    assert not checks.safe_latex(expr)


def test_good_storyboard_passes_exact_checks():
    assert checks.problems(good_storyboard(), "\n".join(PAPER_LINES)) == []


def test_invented_numbers_are_caught_and_conversions_allowed():
    text = "\n".join(PAPER_LINES)
    sb = good_storyboard()
    sb.scenes[4] = scene("number", value="42%", caption="made up", points=[])
    issues = checks.problems(sb, text)
    assert any("Scene 5" in i and "42" in i for i in issues)
    assert checks.numbers_in("1,200 people, 18.5% and 0.875") == {1200.0, 18.5, 0.875}
    assert checks._supported(87.5, checks.numbers_in("accuracy 0.875"))  # 0.875 printed as 87.5%
    assert checks._supported(3, set())  # small counts are prose


def test_structure_and_speech_problems_are_named():
    sb = good_storyboard()
    sb.scenes[0] = scene("bullets", points=["Only one"])
    sb.scenes[1] = scene("bullets", narration="Too short.")
    sb.scenes[2] = scene("flow", points=[], narration=NARRATION + r" As $x^2$ shows [3].")
    issues = " | ".join(checks.problems(sb, "\n".join(PAPER_LINES)))
    assert "Scene 1 must be the title scene" in issues
    assert "Scene 1 (bullets) needs 2 to 4 points" in issues
    assert "Scene 2 narration is too short" in issues
    assert "Scene 3 narration contains LaTeX" in issues
    assert "Scene 3 (flow) needs 2 to 5 steps" in issues


def test_sanitize_makes_every_scene_drawable():
    sb = good_storyboard()
    sb.scenes[3] = scene("chart", bars=[], points=[])                                 # nothing to chart
    sb.scenes[2] = scene("equation", equation=r"\input{x}", points=[])                # unsafe: drawn as text
    sb.scenes[1] = scene("compare", heading="word " * 30, points=["a"], points_b=[])  # one side missing
    sb.scenes.append(scene("bullets", narration="   "))                               # nothing to say
    out = checks.sanitize(sb)
    kinds = [s.kind for s in out.scenes]
    assert kinds == ["title", "bullets", "equation", "bullets", "number", "summary"]
    assert len(out.scenes[1].heading) <= 60 and out.scenes[1].heading.endswith("…")
    assert 1 <= len(out.scenes[3].points) <= 4  # rebuilt from the narration
    for i, s in enumerate(out.scenes):
        if s.kind not in ("equation", "title"):
            assert checks.scene_problems(i, s) == []


# --- captions, speech, PDF text ------------------------------------------------------------------

def test_captions_follow_the_narration():
    scenes = [scene(narration="First sentence here. " * 6), scene(narration="A much longer second scene, " * 8 + "the end.")]
    timings = [captions.Timing(0, 0.5, 6.0, 7.7), captions.Timing(7.7, 0.5, 9.0, 10.7)]
    vtt = captions.webvtt(scenes, timings)
    assert vtt.startswith("WEBVTT")
    stamps = [line.split(" --> ") for line in vtt.splitlines() if "-->" in line]
    assert stamps[0][0] == "00:00:00.500"
    starts = [s for s, _ in stamps]
    assert starts == sorted(starts)
    assert stamps[-1][1] == "00:00:17.200"  # 7.7 + 0.5 + 9.0
    cue_lines = [line for line in vtt.splitlines() if line and "-->" not in line and not line.isdigit() and line != "WEBVTT"]
    assert all(len(c) <= captions.MAX_CUE_CHARS for c in cue_lines)
    ch = captions.chapters(scenes, timings)
    assert [(c.start, c.end) for c in ch] == [(0.0, 7.7), (7.7, 18.4)]


def test_speakable_spells_out_symbols():
    said = speakable("Up 37% (2.4× faster, e.g. on GPUs); see https://x.org **now** & later, ≈5 runs")
    assert "37 percent" in said and "2.4 times" in said and "for example" in said
    assert "https" not in said and "*" not in said and " and later" in said and "about 5" in said


def test_silent_speaker_writes_a_real_wav(tmp_path):
    seconds = SilentSpeaker().speak("one two three " * 20, tmp_path / "a.wav")
    assert 20 < seconds < 30
    from attune.explainer.tts import wav_seconds
    assert wav_seconds(tmp_path / "a.wav") == pytest.approx(seconds)


def test_pdf_text_cleanup_and_chunking():
    assert clean("hyphen-\nated words\nwrap here.\n\n\n\nNext ﬁle") == "hyphenated words wrap here.\n\nNext file"
    body = "Intro text. " * 200
    assert drop_references(body + "\nReferences\n[1] A ref") == body.rstrip()
    assert drop_references("References\n" + body) == "References\n" + body  # early heading: not the list
    text = "\n\n".join(f"Paragraph {i} " + "word " * 150 for i in range(40))
    parts = chunks(text, size=3000, overlap=200)
    assert all(len(p) <= 3000 + 250 for p in parts)
    assert "Paragraph 0" in parts[0] and "Paragraph 39" in parts[-1]
    assert looks_like_pdf(b"%PDF-1.7\n...") and looks_like_pdf(b"\n %PDF-1.4") and not looks_like_pdf(b"<html>")


def test_read_pdf_rejects_files_without_text(tmp_path):
    pytest.importorskip("pypdf")
    from attune.explainer.pdf import read_pdf
    p = tmp_path / "empty.pdf"
    p.write_bytes(make_pdf(["Hi"]))
    with pytest.raises(PaperError, match="almost no readable text"):
        read_pdf(p, max_pages=10, max_chars=50_000)
    p.write_bytes(b"%PDF-1.4 this is not really a pdf")
    with pytest.raises(PaperError):
        read_pdf(p, max_pages=10, max_chars=50_000)


def test_merge_facts_dedupes_and_keeps_results_first():
    f = lambda kind, text: Fact(kind=kind, text=text)  # noqa: E731
    notes = [ChunkNotes(facts=[f("context", "Background"), f("result", "It works")]),
             ChunkNotes(facts=[f("result", "It  WORKS"), f("method", "We built it")])]
    assert [x.text for x in merge_facts(notes)] == ["Background", "It works", "We built it"]
    assert [x.kind for x in merge_facts(notes, limit=2)] == ["result", "method"]


# --- jobs ----------------------------------------------------------------------------------------

def test_quota_counts_per_client_without_storing_ips():
    q = _Quota(per_hour=2)
    assert q.take("1.2.3.4") == 0 and q.take("1.2.3.4") == 0
    assert q.take("1.2.3.4") > 0
    assert q.take("5.6.7.8") == 0
    assert all("1.2.3.4" not in k for k in q._hits)
    assert _Quota(per_hour=0).take("x") == 0


def test_friendly_errors_never_leak_details():
    class RateLimitError(Exception):
        pass

    class Upstream(Exception):
        status_code = 401

    assert "busy" in friendly_error(RateLimitError("quota for org-123 exceeded"))
    assert "not set up correctly" in friendly_error(Upstream("key sk-abc invalid"))
    assert friendly_error(PaperError("password-protected")) == "password-protected"
    assert "org-" not in friendly_error(ValueError("org-123 secret paper text"))


def test_finished_jobs_are_deleted_after_their_time(tmp_path):
    svc = ExplainerService(Settings(cache_dir=tmp_path, explainer_ttl_minutes=1))
    old, new = Job(id="a" * 24, dir=tmp_path / "a"), Job(id="b" * 24, dir=tmp_path / "b")
    for j in (old, new):
        j.dir.mkdir()
        svc.jobs[j.id] = j
    old.finished, new.finished = time.time() - 120, time.time()
    assert svc.sweep() == 1
    assert list(svc.jobs) == [new.id] and not old.dir.exists() and new.dir.exists()


def test_unavailable_without_a_key(tmp_path, monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("ATTUNE_GROQ_API_KEY", raising=False)
    # _env_file=None: a developer's local backend/.env may hold a real key.
    assert "Groq API key" in ExplainerService(Settings(_env_file=None, cache_dir=tmp_path)).unavailable_reason()
    off = Settings(cache_dir=tmp_path, groq_api_key="k", explainer_enabled=False)
    assert "switched off" in ExplainerService(off).unavailable_reason()


def test_app_key_name_also_configures_the_api(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "gsk_test")
    assert Settings().groq_api_key.get_secret_value() == "gsk_test"


# --- the agent, end to end with a fake model and renderer ----------------------------------------

class FakeWriter:
    """Plays the model: first storyboard invents a number, the revision fixes it."""

    def __init__(self) -> None:
        self.directed: list[list[str] | None] = []

    async def digest(self, parts, title_hint):
        assert all("<paper>" not in p for p in parts)
        return [ChunkNotes(facts=[Fact(kind="result", text="Planned breaks raised energy by 18.5 percent."),
                                  Fact(kind="method", text="Energy is modelled as a budget."),
                                  Fact(kind="result", text="Accuracy 87.5 vs 61.2 for a baseline.")])]

    async def direct(self, title_hint, opening, facts, *, previous=None, feedback=None):
        self.directed.append(feedback)
        sb = good_storyboard()
        if not feedback:
            sb.scenes[4] = scene("number", value="99%", caption="invented", points=[])
        return sb

    async def review(self, opening, facts, storyboard):
        return Review(approved=True, issues=[])


def fake_render(spec: dict, workdir: Path, name: str) -> Path:
    from attune.explainer.render import RenderError
    if spec["scene"]["kind"] == "chart":
        raise RenderError("charts are broken today")  # exercises the fallback to bullets
    out = workdir / f"{name}.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i",
                    f"color=c=black:s=160x90:r=30:d={spec['length']:.3f}", "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", str(out)], check=True)
    return out


@pytest.mark.skipif(not HAS_FFMPEG, reason="needs ffmpeg")
def test_agent_revises_then_renders_a_captioned_video(tmp_path):
    pytest.importorskip("langgraph")
    pytest.importorskip("pypdf")
    from attune.explainer.graph import Deps, explain

    pdf = tmp_path / "upload.pdf"
    pdf.write_bytes(make_pdf(PAPER_LINES))
    writer, stages = FakeWriter(), []
    deps = Deps(writer=writer, speaker=SilentSpeaker(words_per_minute=600), render=fake_render, workdir=tmp_path,
                progress=lambda stage, value, msg: stages.append((stage, value)), render_workers=3)
    result = asyncio.run(explain(pdf, deps))

    assert writer.directed[0] is None and any("99" in x for x in writer.directed[1])  # it revised
    assert result.chapters[0].heading == "Can a planner give you energy?"
    assert len(result.chapters) == 6
    assert result.duration == pytest.approx(result.chapters[-1].end, abs=0.3)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["captions.vtt", "explainer.mp4"]  # upload and parts gone
    assert (tmp_path / "captions.vtt").read_text(encoding="utf-8").startswith("WEBVTT")
    order = [s for s, _ in stages]
    assert order[0] == "read" and order[-1] == "assemble" and "render" in order
    values = [v for _, v in stages]
    assert values == sorted(values) or max(values) == 1.0


# --- API -----------------------------------------------------------------------------------------

def _finish(job: Job) -> None:
    job.video.write_bytes(bytes(range(256)) * 40)
    job.captions.write_text("WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.000\nHello\n", encoding="utf-8")
    job.result = ExplainResult(title="Gentle Nudges", duration=10.24,
                               chapters=[Chapter(index=0, heading="Hook", start=0, end=10.24, narration=NARRATION)])
    job.state, job.progress, job.finished = "done", 1.0, time.time()


@pytest.fixture
def explainer_client(tmp_path, raw_feed):
    with make_client(tmp_path, raw_feed, groq_api_key="gsk_test", explainer_per_hour=2) as c:
        wait_ready(c)
        svc: ExplainerService = c.app.state.explainer
        svc._reason = None  # pretend the extra and ffmpeg are installed

        async def fake_run(job: Job) -> None:
            _finish(job)

        svc._run = fake_run
        yield c


def test_status_reports_why_it_is_off(client):
    st = client.get("/v1/explainer").json()
    assert st["enabled"] is False and st["reason"]
    assert st["stages"][0]["id"] == "read"
    r = client.post("/v1/explainer", content=make_pdf(PAPER_LINES), headers={"Content-Type": "application/pdf"})
    assert r.status_code == 503 and r.headers["content-type"].startswith("application/problem+json")


def test_upload_watch_and_delete(explainer_client):
    c = explainer_client
    assert c.get("/v1/explainer").json()["enabled"] is True
    pdf = make_pdf(PAPER_LINES) + b"%" + b"x" * 100_000  # bigger than the API's normal 64 KB limit
    r = c.post("/v1/explainer", content=pdf, headers={"Content-Type": "application/pdf"})
    assert r.status_code == 202, r.text
    job_id = r.json()["id"]
    assert len(job_id) >= 24

    job = c.get(f"/v1/explainer/{job_id}").json()
    assert job["state"] == "done" and job["title"] == "Gentle Nudges"
    assert job["video_url"] == f"/v1/explainer/{job_id}/video" and 0 < job["expires_in_s"] <= 7200

    full = c.get(job["video_url"])
    assert full.status_code == 200 and full.headers["content-type"] == "video/mp4"
    part = c.get(job["video_url"], headers={"Range": "bytes=0-99"})
    assert part.status_code == 206 and len(part.content) == 100
    dl = c.get(job["video_url"], params={"download": "true"})
    assert dl.headers["content-disposition"].startswith("attachment")
    vtt = c.get(job["captions_url"])
    assert vtt.status_code == 200 and vtt.headers["content-type"].startswith("text/vtt")

    assert c.delete(f"/v1/explainer/{job_id}").status_code == 204
    assert c.get(f"/v1/explainer/{job_id}").status_code == 404
    assert c.get(job["video_url"]).status_code == 404


def test_upload_is_validated(explainer_client):
    c = explainer_client
    html = c.post("/v1/explainer", content=b"<html>not a pdf</html>", headers={"Content-Type": "application/pdf"})
    assert html.status_code == 415
    form = c.post("/v1/explainer", content=b"%PDF-1.4", headers={"Content-Type": "text/plain"})
    assert form.status_code == 415
    huge = c.post("/v1/explainer", content=b"%PDF-1.4" + b"0" * (21 * 1024 * 1024), headers={"Content-Type": "application/pdf"})
    assert huge.status_code == 413
    assert c.get("/v1/explainer/short").status_code == 422
    assert c.get("/v1/explainer/" + "z" * 30).status_code == 404


def test_upload_quota(explainer_client):
    c = explainer_client
    pdf, headers = make_pdf(PAPER_LINES), {"Content-Type": "application/pdf"}
    assert [c.post("/v1/explainer", content=pdf, headers=headers).status_code for _ in range(2)] == [202, 202]
    busy = c.post("/v1/explainer", content=pdf, headers=headers)
    assert busy.status_code == 429 and int(busy.headers["retry-after"]) > 0
