"""Text sanitation for feed strings.

The sandbox feed is seeded with HTML entities (sometimes double-encoded), LaTeX math, TeX dashes,
non-Latin scripts, combining diacritics and emoji. We produce clean, display-ready Unicode text and
never interpret markup: everything returned here is plain text.
"""

from __future__ import annotations

import html
import re
import unicodedata

_TAG = re.compile(r"<[^>]{0,200}>")
_WS = re.compile(r"\s+")
# TeX inline math: opening $ not followed by space, closing $ not preceded by space.
# This keeps currency such as "$9.99 vs. $12" intact.
_INLINE_MATH = re.compile(r"\$(?=\S)([^$\n]{1,120}?)(?<=\S)\$(?!\d)")
_TEXT_MACRO = re.compile(r"\\(?:textit|textbf|emph|texttt|textrm|mathrm|mathit|mathbf|text)\{([^{}]*)\}")
_DROP_MACRO = re.compile(r"\\(?:cite|ref|label|footnote)\{[^{}]*\}")
_SUB_SUP = re.compile(r"([_^])\{([^{}]*)\}|([_^])(\w)")

_MACROS = {
    r"\times": "×", r"\cdot": "·", r"\pm": "±", r"\leq": "≤", r"\le": "≤", r"\geq": "≥",
    r"\ge": "≥", r"\neq": "≠", r"\approx": "≈", r"\sim": "~", r"\infty": "∞", r"\rightarrow": "→",
    r"\to": "→", r"\leftarrow": "←", r"\alpha": "α", r"\beta": "β", r"\gamma": "γ", r"\delta": "δ",
    r"\epsilon": "ε", r"\eta": "η", r"\theta": "θ", r"\lambda": "λ", r"\mu": "μ", r"\pi": "π",
    r"\rho": "ρ", r"\sigma": "σ", r"\tau": "τ", r"\phi": "φ", r"\chi": "χ", r"\omega": "ω",
    r"\Delta": "Δ", r"\Sigma": "Σ", r"\%": "%", r"\&": "&", r"\#": "#", r"\_": "_",
}
_SUPERSCRIPTS = str.maketrans("0123456789+-=()n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ")


def _replace_macros(s: str) -> str:
    # Longest first so "\leq" wins over "\le".
    for macro in sorted(_MACROS, key=len, reverse=True):
        if macro in s:
            s = re.sub(re.escape(macro) + r"(?![A-Za-z])", _MACROS[macro], s)
    return s


def _math_to_text(match: re.Match[str]) -> str:
    inner = _replace_macros(match.group(1))

    def subsup(m: re.Match[str]) -> str:
        op = m.group(1) or m.group(3)
        body = m.group(2) if m.group(2) is not None else m.group(4)
        if op == "^" and all(ch in "0123456789+-=()n" for ch in body):
            return body.translate(_SUPERSCRIPTS)
        return body if op == "_" else f"^{body}"

    inner = _SUB_SUP.sub(subsup, inner)
    return inner.replace("{", "").replace("}", "").replace("\\", "")


def clean_text(value: object, *, max_len: int | None = None) -> str:
    """Return display-ready plain text. Never raises; ``None`` becomes ``""``."""
    if value is None:
        return ""
    s = str(value)
    for _ in range(3):  # double-encoded entities ("&amp;quot;") are common in the wild
        unescaped = html.unescape(s)
        if unescaped == s:
            break
        s = unescaped
    s = _TAG.sub(" ", s)
    s = _INLINE_MATH.sub(_math_to_text, s)
    s = _TEXT_MACRO.sub(r"\1", s)
    s = _DROP_MACRO.sub("", s)
    s = _replace_macros(s)
    s = s.replace("---", "—").replace(" -- ", " – ").replace("``", "“").replace("''", "”")
    s = s.replace("\u00a0", " ").replace("\u200b", "")
    s = unicodedata.normalize("NFC", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Cc" or ch in "\n\t")
    s = _WS.sub(" ", s).strip()
    if max_len is not None and len(s) > max_len:
        s = s[: max_len - 1].rstrip() + "…"
    return s


def fold(s: str) -> str:
    """Accent- and case-insensitive key for matching ("Müller" ~ "muller")."""
    decomposed = unicodedata.normalize("NFKD", s.casefold())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))
