"""Text out of an uploaded PDF, cleaned up for a language model, and split into chunks."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

MIN_TEXT_CHARS = 800


class PaperError(Exception):
    """A problem with the uploaded file. The message is safe to show to the person."""


@dataclass(frozen=True)
class Paper:
    title_hint: str
    text: str
    pages: int
    truncated: bool


def looks_like_pdf(head: bytes) -> bool:
    return head.lstrip()[:5] == b"%PDF-"


_REFERENCES = re.compile(r"\n\s*(?:\d+\.?\s*)?(references|bibliography|works cited)\s*\n", re.I)


def clean(text: str) -> str:
    """Undo the usual PDF extraction damage: hyphenated line breaks, ligatures, ragged spacing."""
    text = text.replace("\r", "\n").replace("­", "")
    for a, b in {"ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl", " ": " "}.items():
        text = text.replace(a, b)
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    # Single line breaks inside a paragraph become spaces; blank lines stay paragraph breaks.
    text = re.sub(r"(?<!\n)\n(?!\n)", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def drop_references(text: str) -> str:
    """Cut the reference list (the last References heading in the second half of the paper)."""
    matches = [m for m in _REFERENCES.finditer(text) if m.start() > len(text) * 0.5]
    return text[: matches[-1].start()].rstrip() if matches else text


def read_pdf(path: Path, *, max_pages: int, max_chars: int) -> Paper:
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError

    try:
        reader = PdfReader(path)
        if reader.is_encrypted and not reader.decrypt(""):
            raise PaperError("This PDF is password-protected. Please upload a copy without a password.")
        pages = reader.pages
        count = len(pages)
        raw = []
        for page in list(pages)[:max_pages]:
            raw.append(page.extract_text() or "")
        meta_title = (reader.metadata.title if reader.metadata else None) or ""
    except PaperError:
        raise
    except (PdfReadError, ValueError, KeyError, TypeError, OSError) as exc:
        raise PaperError("This file could not be read as a PDF. Is it damaged?") from exc

    # Page breaks are paragraph breaks.
    text = drop_references(clean("\n\n".join(raw)))
    if len(text) < MIN_TEXT_CHARS:
        raise PaperError("There is almost no readable text in this PDF. Scanned papers are not supported yet.")
    truncated = count > max_pages or len(text) > max_chars
    text = text[:max_chars]
    return Paper(title_hint=_title_hint(meta_title, text), text=text, pages=count, truncated=truncated)


def _title_hint(meta_title: str, text: str) -> str:
    t = " ".join(meta_title.split())
    if 12 <= len(t) <= 200 and not re.search(r"\.(docx?|tex|pdf)$|^untitled|^microsoft word", t, re.I):
        return t
    return text[:200].split("\n")[0][:160]


def chunks(text: str, size: int = 9000, overlap: int = 300) -> list[str]:
    """Paragraph-aligned pieces of about ``size`` characters, overlapping a little for context."""
    paras = [p for p in text.split("\n\n") if p.strip()]
    out: list[str] = []
    cur = ""
    for p in paras:
        while len(p) > size:  # one huge "paragraph" (a whole page without breaks)
            head, p = p[:size], p[size - overlap:]
            if cur:
                out.append(cur)
                cur = ""
            out.append(head)
        if cur and len(cur) + len(p) + 2 > size:
            out.append(cur)
            cur = cur[-overlap:] + "\n\n" + p if overlap else p
        else:
            cur = f"{cur}\n\n{p}" if cur else p
    if cur.strip():
        out.append(cur)
    return out
