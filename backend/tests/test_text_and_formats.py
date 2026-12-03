import pytest

from attune.domain.formats import Format, classify, is_remote
from attune.feed.text import clean_text, fold


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Fish &amp;amp; Chips", "Fish & Chips"),  # double-encoded entity
        ("A&nbsp;B &mdash; C", "A B — C"),
        ("We ran $n=68$ participants", "We ran n=68 participants"),
        ("$N_1=54$ and $N_2=382$", "N1=54 and N2=382"),
        ("a $2\\times 3$ design", "a 2× 3 design"),
        ("costs $9.99 vs. $12 today", "costs $9.99 vs. $12 today"),  # currency is not math
        ("pair collaboration---characterised", "pair collaboration—characterised"),
        ("<b>bold</b> text", "bold text"),
        ("\\textit{italic} words\\cite{x}", "italic words"),
        ("é", "é"),  # NFC
        ("tab\u0007bell", "tabbell"),
        (None, ""),
        ("   spaced\n\n out  ", "spaced out"),
    ],
)
def test_clean_text(raw, expected):
    assert clean_text(raw) == expected


def test_clean_text_keeps_scripts_and_emoji():
    s = "🎉 テスト тест اختبار Test"
    assert clean_text(s) == s


def test_clean_text_truncates():
    assert clean_text("x" * 50, max_len=10) == "x" * 9 + "…"


def test_fold_is_accent_insensitive():
    assert fold("Zoë MÜLLER") == "zoe muller"


@pytest.mark.parametrize(
    ("name", "fmt"),
    [
        ("Paper", Format.PAPERS), ("Remote Paper", Format.PAPERS), ("Keynotes", Format.KEYNOTE),
        ("Plenary and Keynote", Format.KEYNOTE), ("Interactivity", Format.DEMOS),
        ("Interactive Demos", Format.DEMOS), ("Late-Breaking Work", Format.LATE_BREAKING),
        ("Posters", Format.POSTERS), ("SIG", Format.SIG), ("SIGCHI Awards", Format.AWARDS),
        ("Meet-Ups", Format.MEETUP), ("In Person Doctoral Consortium", Format.MENTORING),
        ("Student Research Competition", Format.COMPETITION), ("Alt CHI", Format.ALTCHI),
        ("Journals", Format.JOURNAL), ("Break", Format.BREAK), ("Course", Format.COURSE),
        ("Video Showcase", Format.VIDEO), ("Global Plaza", Format.EVENT), ("", Format.OTHER),
    ],
)
def test_classify_across_years(name, fmt):
    assert classify(name) is fmt


def test_remote_detection():
    assert is_remote("Remote Late-Breaking Work")
    assert not is_remote("Paper")
