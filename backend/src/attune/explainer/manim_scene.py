# ruff: noqa: F403, F405
"""ManimGL scene templates for the paper explainer, in the 3Blue1Brown style.

Run by ``python -m manimlib manim_scene.py ExplainerScene`` in a subprocess, one scene per run.
Everything it draws comes from the JSON file named by ``ATTUNE_SCENE_SPEC``: the storyboard is
data, so no model-written code ever runs. Reveals are timed against the narration: point *i* of
*n* appears as the voice reaches roughly the *i*-th part of what it says.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import textwrap
from itertools import pairwise
from pathlib import Path

import manimlib.utils.tex_file_writing as _tex_writing
from manimlib import *


class _SafeLatex:
    """Fixes for how ManimGL 1.7 calls TeX, and a tighter sandbox:

    * it passes xelatex's ``-no-pdf`` to latex too, which MiKTeX refuses;
    * it hands TeX absolute paths in the temp folder, which break when they contain ``~`` (Windows
      short names) or spaces, so TeX runs inside that folder with relative names instead;
    * TeX never runs shell commands (the expression is also allow-listed before it gets here).
    """

    def __getattr__(self, name):
        return getattr(subprocess, name)

    @staticmethod
    def run(args, *rest, **kwargs):
        if args and str(args[0]) in ("latex", "xelatex"):
            compiler, flags = str(args[0]), [str(a) for a in args[1:]]
            out_dir = next((f.split("=", 1)[1] for f in flags if f.startswith("-output-directory=")), None)
            fixed = [compiler, "-no-shell-escape"]
            for f in flags:
                if compiler == "latex" and f == "-no-pdf":
                    continue
                if out_dir and f.startswith("-output-directory="):
                    f = "-output-directory=."
                elif out_dir and f.endswith(".tex"):
                    f = Path(f).name
                fixed.append(f)
            if out_dir:
                kwargs["cwd"] = out_dir
            args = fixed
        return subprocess.run(args, *rest, **kwargs)


_tex_writing.subprocess = _SafeLatex()

ACCENTS = {"blue": BLUE_C, "teal": TEAL_C, "yellow": YELLOW_C, "green": GREEN_C, "gold": GOLD_C}
MUTED = GREY_B
FADE_OUT = 0.5


def load_spec() -> dict:
    return json.loads(Path(os.environ["ATTUNE_SCENE_SPEC"]).read_text(encoding="utf-8"))


class ExplainerScene(Scene):
    def construct(self) -> None:
        spec = load_spec()
        self.spec = spec
        self.sc = spec["scene"]
        self.font = spec.get("font") or ""
        self.length = float(spec["length"])
        self.lead = float(spec["lead"])
        self.speech = float(spec["speech"])
        self.elapsed = 0.0
        self.accent = ACCENTS.get(spec.get("accent", "blue"), BLUE_C)

        self.dots = self.progress_dots(spec["index"], spec["total"])
        self.add(self.dots)
        draw = getattr(self, f"draw_{self.sc['kind']}", self.draw_bullets)
        draw()
        self.hold_until(self.length - FADE_OUT)
        leaving = [m for m in self.mobjects if m is not self.dots]
        if leaving:
            self.act(*[FadeOut(m) for m in leaving], run_time=FADE_OUT)
        self.hold_until(self.length)

    # --- timing -------------------------------------------------------------------------------

    def act(self, *animations, run_time: float = 1.0, **kwargs) -> None:
        room = self.length - FADE_OUT - self.elapsed
        run_time = max(0.15, min(run_time, room)) if room > 0.15 else 0.15
        self.play(*animations, run_time=run_time, **kwargs)
        self.elapsed += run_time

    def hold_until(self, t: float) -> None:
        gap = t - self.elapsed
        if gap > 1 / 60:
            self.wait(gap)
            self.elapsed = t

    def beat(self, i: int, n: int) -> float:
        """When the *i*-th of *n* parts of the narration begins."""
        return self.lead + self.speech * i / max(n, 1)

    # --- building blocks ----------------------------------------------------------------------

    def text(self, s: str, size: float = 36, color=WHITE, wrap: int | None = 44, width: float = 12.5,
             align: str = "CENTER", **kwargs) -> Text:
        s = " ".join(str(s).split())
        if wrap:
            s = "\n".join(textwrap.wrap(s, wrap)) or " "
        t = Text(s, font_size=size, font=self.font, alignment=align, **kwargs)
        t.set_color(color)
        t.n_lines = s.count("\n") + 1
        if t.get_width() > width:
            t.set_width(width)
        return t

    def heading(self) -> VGroup:
        title = self.text(self.sc["heading"], 54, wrap=36)
        title.to_edge(UP, buff=0.55)
        rule = Line(LEFT, RIGHT).set_width(max(title.get_width() + 0.6, 3)).next_to(title, DOWN, buff=0.22)
        rule.set_stroke(self.accent, width=[0, 4, 4, 0])
        self.act(Write(title), ShowCreation(rule), run_time=1.0)
        return VGroup(title, rule)

    def progress_dots(self, index: int, total: int) -> VGroup:
        dots = VGroup(*[Dot(radius=0.045, fill_color=GREY_D) for _ in range(total)])
        dots.arrange(RIGHT, buff=0.18).to_edge(DOWN, buff=0.3)
        dots[index].set_fill(self.accent).scale(1.6)
        return dots

    def check_mark(self, color=GREEN_C) -> VMobject:
        mark = VMobject().set_points_as_corners([LEFT * 0.18 + UP * 0.02, DOWN * 0.14, RIGHT * 0.24 + UP * 0.24])
        return mark.set_stroke(color, width=6)

    def body_center(self, mob: Mobject, top: Mobject) -> Mobject:
        """Centre ``mob`` in the space between the heading and the progress dots."""
        upper = top.get_bottom()[1] - 0.3
        lower = self.dots.get_top()[1] + 0.3
        room_h, room_w = upper - lower, 12.5
        mob.set_max_height(room_h)
        mob.set_max_width(room_w)
        # A sparse scene may grow a little to fill the frame, never past the room it has.
        grow = min(1.3, room_h * 0.85 / max(mob.get_height(), 1e-6), room_w * 0.85 / max(mob.get_width(), 1e-6))
        if grow > 1:
            mob.scale(grow)
        return mob.move_to([0, (upper + lower) / 2, 0])

    def rows(self, points: list[str], bullet_factory, size: float = 42, wrap: int = 40) -> VGroup:
        rows = VGroup()
        for p in points:
            mark = bullet_factory()
            label = self.text(p, size, wrap=wrap, align="LEFT", width=11)
            mark.next_to(label, LEFT, buff=0.35).align_to(label, UP)
            # Centre the mark on the first line, whatever the glyphs on it.
            mark.shift(DOWN * max(0.0, label.get_height() / label.n_lines / 2 - mark.get_height() / 2))
            rows.add(VGroup(mark, label))
        return rows.arrange(DOWN, buff=0.5, aligned_edge=LEFT)

    def reveal_in_turn(self, parts, start: int = 0, slots: int | None = None, **anim) -> None:
        slots = slots or len(parts)
        for i, part in enumerate(parts):
            self.hold_until(self.beat(start + i, slots))
            self.act(FadeIn(part, shift=anim.get("shift", RIGHT * 0.25)), run_time=0.7)

    # --- scene kinds --------------------------------------------------------------------------

    def draw_title(self) -> None:
        kicker = self.text("A paper, explained", 30, MUTED, wrap=None)
        title = self.text(self.spec["title"], 70, wrap=28, width=13)
        question = self.text(self.sc["heading"], 44, YELLOW_C, wrap=44)
        group = VGroup(kicker, title, question).arrange(DOWN, buff=0.6)
        grow = min(1.5, 11.5 / group.get_width(), 5.5 / group.get_height())
        if grow > 1:
            group.scale(grow)
        group.move_to(UP * 0.25)
        rule = Line(LEFT, RIGHT).set_width(min(title.get_width(), 8)).next_to(title, DOWN, buff=0.3)
        rule.set_stroke(self.accent, width=[0, 3, 3, 0])
        self.act(FadeIn(kicker, shift=DOWN * 0.2), run_time=0.6)
        self.act(Write(title), run_time=min(2.4, 0.9 + 0.03 * len(self.spec["title"])))
        self.act(ShowCreation(rule), run_time=0.5)
        self.hold_until(self.beat(1, 2))
        self.act(FadeIn(question, shift=UP * 0.3), run_time=0.9)

    def draw_bullets(self) -> None:
        head = self.heading()
        rows = self.rows(self.sc.get("points") or [], lambda: Dot(radius=0.08, fill_color=self.accent))
        self.body_center(rows, head)
        self.reveal_in_turn(list(rows))

    def draw_summary(self) -> None:
        head = self.heading()
        rows = self.rows(self.sc.get("points") or [], self.check_mark)
        self.body_center(rows, head)
        for i, row in enumerate(rows):
            self.hold_until(self.beat(i, len(rows)))
            self.act(ShowCreation(row[0]), FadeIn(row[1], shift=RIGHT * 0.2), run_time=0.7)
        self.hold_until(self.beat(len(rows), len(rows) + 1))
        self.act(LaggedStartMap(Indicate, VGroup(*[r[0] for r in rows]), color=YELLOW_C), run_time=1.2)

    def draw_equation(self) -> None:
        head = self.heading()
        expr = self.sc.get("equation", "")
        eq = Tex(expr, font_size=80) if self.spec.get("tex") else self.text(expr, 48, wrap=40)
        eq.set_color(WHITE)
        eq.set_max_width(11)  # leaves room for the highlight box inside the frame
        caption = self.text(self.sc.get("caption") or "", 38, MUTED, wrap=52)
        group = VGroup(eq, caption).arrange(DOWN, buff=0.7) if self.sc.get("caption") else VGroup(eq)
        self.body_center(group, head)
        self.hold_until(self.lead)
        self.act(Write(eq), run_time=min(2.5, max(1.2, self.speech * 0.25)))
        if self.sc.get("caption"):
            self.hold_until(self.beat(1, 3))
            self.act(FadeIn(caption, shift=UP * 0.2), run_time=0.8)
        self.hold_until(self.beat(2, 3))
        box = SurroundingRectangle(eq, buff=0.25, color=YELLOW_C)
        self.act(ShowCreation(box), run_time=0.9)
        self.act(FlashAround(eq, color=YELLOW_C), run_time=1.0)

    def draw_chart(self) -> None:
        head = self.heading()
        bars = self.sc.get("bars") or []
        values = [max(0.0, float(b["value"])) for b in bars]
        top = max(values) or 1.0
        n = len(bars)
        width = min(11.0, 2.2 * n)
        slot = width / n
        height = 3.6
        chart = VGroup()
        base = Line(LEFT * width / 2, RIGHT * width / 2).set_stroke(GREY_B, 2)
        best = max(range(n), key=lambda i: values[i])
        rects, labels, numbers = VGroup(), VGroup(), VGroup()
        for i, (b, v) in enumerate(zip(bars, values, strict=True)):
            x = -width / 2 + (i + 0.5) * slot
            h = max(0.04, height * v / top)
            color = YELLOW_C if i == best else self.accent
            rect = Rectangle(width=slot * 0.6, height=h).set_fill(color, 0.9).set_stroke(width=0)
            rect.move_to([x, h / 2, 0])
            label = self.text(b["label"], 30, MUTED, wrap=14, width=slot * 0.95).next_to([x, 0, 0], DOWN, buff=0.25)
            number = self.text(_fmt(v), 36, color, wrap=None).next_to(rect, UP, buff=0.15)
            rects.add(rect)
            labels.add(label)
            numbers.add(number)
        unit = self.text(self.sc.get("unit") or "", 30, MUTED, wrap=None)
        unit.next_to(base, UP, buff=height + 0.6).align_to(base, LEFT)
        chart.add(base, rects, labels, numbers, unit)
        self.body_center(chart, head)
        self.hold_until(self.lead)
        self.act(ShowCreation(base), FadeIn(labels, lag_ratio=0.1), FadeIn(unit), run_time=0.8)
        grow_until = self.beat(1, 2)
        self.act(
            LaggedStart(*[GrowFromEdge(r, DOWN) for r in rects], lag_ratio=0.25),
            LaggedStart(*[FadeIn(t, shift=UP * 0.2) for t in numbers], lag_ratio=0.25),
            run_time=max(1.2, min(3.0, grow_until - self.elapsed)),
        )
        self.hold_until(self.beat(2, 3))
        self.act(Indicate(numbers[best], color=YELLOW_C, scale_factor=1.3), run_time=1.0)

    def draw_flow(self) -> None:
        head = self.heading()
        steps = self.sc.get("points") or []
        boxes = VGroup()
        for i, s in enumerate(steps):
            label = self.text(s, 36, wrap=12, width=2.8)
            box = RoundedRectangle(width=max(label.get_width() + 0.6, 2.2), height=max(label.get_height() + 0.6, 1.3),
                                   corner_radius=0.2)
            box.set_stroke(self.accent if i < len(steps) - 1 else YELLOW_C, 3).set_fill(self.accent, 0.08)
            label.move_to(box)
            boxes.add(VGroup(box, label))
        boxes.arrange(RIGHT, buff=0.9)
        if boxes.get_width() > 13:
            boxes.set_width(13)
        arrows = VGroup(*[
            Arrow(a.get_right(), b.get_left(), buff=0.12, thickness=3, fill_color=GREY_B)
            for a, b in pairwise(boxes)
        ])
        self.body_center(VGroup(boxes, arrows), head)
        n = len(boxes)
        for i, box in enumerate(boxes):
            self.hold_until(self.beat(i, n))
            anims = [FadeIn(box, shift=RIGHT * 0.2)]
            if i:
                anims.insert(0, GrowArrow(arrows[i - 1]))
            self.act(*anims, run_time=0.8)
        self.hold_until(self.beat(n, n + 1))
        if len(arrows):
            self.act(LaggedStartMap(Indicate, arrows, color=YELLOW_C, lag_ratio=0.3), run_time=1.2)
        self.act(Indicate(boxes[-1], color=YELLOW_C, scale_factor=1.08), run_time=0.9)

    def draw_number(self) -> None:
        head = self.heading()
        value = self.text(self.sc.get("value") or "", 150, YELLOW_C, wrap=None)
        caption = self.text(self.sc.get("caption") or "", 42, MUTED, wrap=46)
        group = VGroup(value, caption).arrange(DOWN, buff=0.6)
        self.body_center(group, head)
        self.hold_until(self.lead)
        self.act(FadeIn(value, scale=0.6), run_time=1.0)
        self.act(Flash(value.get_corner(UR), color=YELLOW_C, flash_radius=0.4), run_time=0.7)
        self.hold_until(self.beat(1, 3))
        self.act(FadeIn(caption, shift=UP * 0.2), run_time=0.8)

    def draw_compare(self) -> None:
        head = self.heading()
        cols = VGroup()
        for label, points, color in (
            (self.sc.get("label_a", ""), self.sc.get("points") or [], self.accent),
            (self.sc.get("label_b", ""), self.sc.get("points_b") or [], YELLOW_C),
        ):
            title = self.text(label, 46, color, wrap=20, width=5.8)
            rows = self.rows(points, lambda c=color: Dot(radius=0.08, fill_color=c), size=36, wrap=24)
            rows.set_max_width(5.6)
            cols.add(VGroup(title, rows).arrange(DOWN, buff=0.5))
        cols.arrange(RIGHT, buff=1.4, aligned_edge=UP)
        divider = DashedLine(UP, DOWN).set_height(cols.get_height()).move_to(cols).set_stroke(GREY_D, 2)
        group = VGroup(cols, divider)
        self.body_center(group, head)
        self.act(ShowCreation(divider), run_time=0.5)
        left, right = cols
        parts = [left[0], *left[1], right[0], *right[1]]
        self.reveal_in_turn(parts, shift=UP * 0.2)

    def draw_quote(self) -> None:
        mark = self.text("“", 220, self.accent, wrap=None)
        quote = self.text(self.sc.get("caption") or self.sc["heading"], 50, wrap=36, slant=ITALIC)
        source = self.text("— from the paper", 32, MUTED, wrap=None)
        group = VGroup(quote, source).arrange(DOWN, buff=0.6, aligned_edge=RIGHT).move_to(DOWN * 0.1)
        mark.next_to(group, UP, buff=0.2).align_to(group, LEFT).shift(LEFT * 0.3)
        self.act(FadeIn(mark, scale=0.7), run_time=0.6)
        self.hold_until(self.lead)
        self.act(Write(quote), run_time=min(4.0, max(1.5, self.speech * 0.4)))
        self.act(FadeIn(source, shift=LEFT * 0.2), run_time=0.6)


def _fmt(v: float) -> str:
    if float(v).is_integer():
        return f"{int(v):,}"
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return re.sub(r"^0\.", "0.", s)
