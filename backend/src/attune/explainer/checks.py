"""Deterministic checks on a storyboard, and the clean-up that makes any storyboard renderable.

``problems`` finds what the agent must fix (it is fed back to the model as revision notes);
``sanitize`` runs after the last revision and guarantees the renderer only ever sees scenes it
can draw. Neither needs a model, so both are cheap, exact and tested.
"""

from __future__ import annotations

import re

from attune.explainer.models import Scene, Storyboard

MIN_SCENES, MAX_SCENES = 4, 9
MIN_WORDS, MAX_WORDS = 15, 120

# LaTeX from a paper is untrusted: only plain math commands may reach the TeX compiler, never
# anything that reads or writes files, defines macros or changes catcodes.
SAFE_TEX_COMMANDS = frozenset("""
alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho
varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi
Psi Omega frac dfrac tfrac sqrt sum prod int iint oint lim limsup liminf max min arg argmax argmin sup inf
log ln exp sin cos tan sinh cosh tanh det dim ker Pr mathbb mathbf mathrm mathcal mathit mathsf mathtt
boldsymbol bm operatorname text textbf textit left right big Big bigg Bigg middle cdot cdots ldots dots
vdots ddots times div pm mp leq geq le ge neq ne approx sim simeq equiv propto ll gg in notin subset
subseteq supset supseteq cup cap setminus emptyset varnothing forall exists nabla partial infty to
rightarrow leftarrow Rightarrow Leftarrow leftrightarrow Leftrightarrow mapsto gets implies iff hat bar
tilde vec dot ddot widehat widetilde overline underline overbrace underbrace top intercal mid parallel
perp circ star ast oplus otimes odot langle rangle lfloor rfloor lceil rceil vert Vert lvert rvert lVert
rVert quad qquad prime ell hbar Re Im wedge vee neg land lor binom choose mathop limits nolimits displaystyle
textstyle scriptstyle sigmoid softmax
""".split())  # noqa: SIM905 (a word list reads better than a list literal)
_TEX_TOKEN = re.compile(r"\\([A-Za-z]+|.)", re.S)
_TEX_SYMBOLS = set(",;:! {}|\\_")


def safe_latex(expr: str) -> bool:
    """True when ``expr`` is plain math the renderer may compile with LaTeX."""
    s = expr.strip()
    if not s or len(s) > 240 or "^^" in s or any(c in s for c in "$%#&\n"):
        return False
    depth = 0
    for ch in s:
        depth += (ch == "{") - (ch == "}")
        if depth < 0:
            return False
    if depth:
        return False
    for m in _TEX_TOKEN.finditer(s):
        name = m.group(1)
        if name.isalpha():
            if name not in SAFE_TEX_COMMANDS:
                return False
        elif name not in _TEX_SYMBOLS:
            return False
    return True


_NUMBER = re.compile(r"(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?")


def numbers_in(text: str) -> set[float]:
    """Every number written in ``text`` (thousands separators allowed), rounded for comparison."""
    out = set()
    for m in _NUMBER.finditer(text):
        whole = m.group(1).replace(",", "")
        out.add(round(float(f"{whole}.{m.group(2)}" if m.group(2) else whole), 4))
    return out


def _supported(n: float, source: set[float]) -> bool:
    # Small counts ("three steps", "2 conditions") are prose, not claims. Percentages may appear
    # as fractions in the paper and the other way round.
    if n <= 10 and float(n).is_integer():
        return True
    return any(round(c, 4) in source for c in (n, n / 100, n * 100))


def _words(text: str) -> int:
    return len(text.split())


def scene_problems(i: int, sc: Scene) -> list[str]:
    """What is wrong with one scene's visual, in words the model can act on."""
    n = i + 1
    out: list[str] = []
    if sc.kind in ("bullets", "summary") and not 2 <= len(sc.points) <= 5:
        out.append(f"Scene {n} ({sc.kind}) needs 2 to 4 points, it has {len(sc.points)}.")
    if sc.kind == "flow" and not 2 <= len(sc.points) <= 6:
        out.append(f"Scene {n} (flow) needs 2 to 5 steps in `points`, it has {len(sc.points)}.")
    if sc.kind == "equation" and not safe_latex(sc.equation):
        out.append(f"Scene {n} (equation) needs one plain LaTeX math expression without $ signs, macros or text commands.")
    if sc.kind == "chart":
        if not 2 <= len(sc.bars) <= 6:
            out.append(f"Scene {n} (chart) needs 2 to 6 bars, it has {len(sc.bars)}.")
        elif any(b.value < 0 for b in sc.bars):
            out.append(f"Scene {n} (chart) has a negative bar; use another visual for signed values.")
    if sc.kind == "number" and not sc.value.strip():
        out.append(f"Scene {n} (number) needs the headline figure in `value`.")
    if sc.kind == "compare" and (not sc.points or not sc.points_b or not sc.label_a or not sc.label_b):
        out.append(f"Scene {n} (compare) needs label_a, label_b and points on both sides.")
    if sc.kind == "quote" and not sc.caption.strip():
        out.append(f"Scene {n} (quote) needs the quoted sentence in `caption`.")
    return out


def problems(sb: Storyboard, paper_text: str) -> list[str]:
    """Everything a revision must fix. Empty means the storyboard passes every exact check."""
    out: list[str] = []
    if not MIN_SCENES <= len(sb.scenes) <= MAX_SCENES:
        out.append(f"Use 5 to 8 scenes; there are {len(sb.scenes)}.")
    if sb.scenes and sb.scenes[0].kind != "title":
        out.append("Scene 1 must be the title scene.")
    if sb.scenes and sb.scenes[-1].kind != "summary":
        out.append("The last scene must be a summary scene.")
    source = numbers_in(paper_text)
    for i, sc in enumerate(sb.scenes):
        n = i + 1
        words = _words(sc.narration)
        if words < MIN_WORDS:
            out.append(f"Scene {n} narration is too short ({words} words); say 30 to 90 words.")
        elif words > MAX_WORDS:
            out.append(f"Scene {n} narration is too long ({words} words); keep it under 90 words.")
        if re.search(r"[$\\]|\*\*|\[\d+\]", sc.narration):
            out.append(f"Scene {n} narration contains LaTeX, markdown or a citation marker; write it as speech.")
        out += scene_problems(i, sc)
        shown = " ".join([sc.heading, sc.narration, sc.value, sc.caption, *sc.points, *sc.points_b])
        unsupported = sorted(x for x in numbers_in(shown) | {round(b.value, 4) for b in sc.bars} if not _supported(x, source))
        if unsupported:
            nums = ", ".join(f"{x:g}" for x in unsupported[:4])
            out.append(f"Scene {n} uses numbers that are not in the paper ({nums}); use only reported figures.")
    return out


def _clip_words(text: str, n: int) -> str:
    words = text.split()
    return " ".join(words[:n]) + ("…" if len(words) > n else "")


def _clip(text: str, n: int) -> str:
    text = " ".join(text.split())
    if len(text) <= n:
        return text
    return text[: n - 1].rsplit(" ", 1)[0].rstrip(",;:–-") + "…"


def _sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", " ".join(text.split())) if s]


def as_bullets(sc: Scene) -> Scene:
    """A scene whose visual cannot be drawn becomes a list of its key sentences."""
    points = [p for p in [*sc.points, *sc.points_b] if p.strip()]
    if len(points) < 2:
        points = [_clip_words(s, 8) for s in _sentences(sc.narration)[:3]]
    if len(points) < 2:  # a single sentence: split it at its clauses
        points = [_clip_words(p, 8) for p in re.split(r"[,;:]\s+", sc.narration) if p.strip()][:3] or [sc.heading]
    return sc.model_copy(update={"kind": "bullets", "points": points[:4]})


def sanitize(sb: Storyboard) -> Storyboard:
    """Clip, repair or downgrade anything the renderer could not draw well. Never raises."""
    scenes: list[Scene] = []
    for sc in sb.scenes:
        if not sc.narration.strip():
            continue
        sc = sc.model_copy(update={
            "heading": _clip(_clip_words(sc.heading, 9), 60),
            "narration": " ".join(sc.narration.split()),
            "points": [_clip(p, 60) for p in sc.points if p.strip()][:5],
            "points_b": [_clip(p, 60) for p in sc.points_b if p.strip()][:5],
            "label_a": _clip(sc.label_a, 28), "label_b": _clip(sc.label_b, 28),
            "caption": _clip(sc.caption, 200 if sc.kind == "quote" else 90),
            "value": _clip(sc.value, 12), "unit": _clip(sc.unit, 24),
            "bars": [b.model_copy(update={"label": _clip(b.label, 22)}) for b in sc.bars][:6],
        })
        broken = scene_problems(0, sc)
        if broken and sc.kind == "equation" and sc.equation.strip():
            pass  # drawn as plain text when it is not safe LaTeX
        elif broken and sc.kind == "title":
            pass  # the title scene needs nothing beyond the paper's title
        elif broken:
            sc = as_bullets(sc)
        scenes.append(sc)
    if len(scenes) > MAX_SCENES + 1:
        scenes = [*scenes[:MAX_SCENES], scenes[-1]]
    return sb.model_copy(update={"title": _clip(sb.title, 140), "scenes": scenes})
