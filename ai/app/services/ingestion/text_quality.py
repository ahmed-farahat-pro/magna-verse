"""The gate that decides pypdf vs OCR, per page.

Three tiers, cheapest first — structural ratios (ported from
`ai/utils/file_parsing.py:parse_native_pdf`), fingerprint regexes for the
failure modes a ratio test cannot see, then a real Arabic/English lexicon
check via `wordfreq`. Every rejection carries a `reason` so a reroute to OCR
is always explainable, never a silent guess.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from wordfreq import zipf_frequency

from app.config import get_settings

_CID_RUN_RE = re.compile(r"(?:\(cid:\d+\)){2,}")
_PUA_RE = re.compile(r"[\uE000-\uF8FF]")
_REPLACEMENT_RE = re.compile(r"\uFFFD")
_ARABIC_PRESENTATION_RE = re.compile(r"[\uFB50-\uFDFF\uFE70-\uFEFF]")
_WORD_RE = re.compile(r"[^\W\d_]+", re.UNICODE)

_TASHKEEL_RE = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]")
_ARABIC_FOLD = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه"})


def is_arabic_char(ch: str) -> bool:
    cp = ord(ch)
    return (
        0x0600 <= cp <= 0x06FF
        or 0x0750 <= cp <= 0x077F
        or 0x08A0 <= cp <= 0x08FF
        or 0xFB50 <= cp <= 0xFDFF
        or 0xFE70 <= cp <= 0xFEFF
    )


def classify_script(text: str) -> str:
    """'ar' if any Arabic codepoint is present, else 'en'. Codepoint-based,
    not `langdetect`, which raises on garbage — exactly the input this gate
    has to be able to judge."""
    for ch in text:
        if is_arabic_char(ch):
            return "ar"
    return "en"


def _normalize_arabic(token: str) -> str:
    token = unicodedata.normalize("NFKC", token)
    token = _TASHKEEL_RE.sub("", token)
    return token.translate(_ARABIC_FOLD)


@dataclass(frozen=True, slots=True)
class PageQuality:
    valid: bool
    score: float
    reason: str | None
    script: str


def _structural(text: str) -> tuple[bool, float, str | None]:
    settings = get_settings()
    # Tashkeel inflates both the char count and the average word length
    # without changing how many *words* are actually on the page — measuring
    # the structural ratios on the stripped form keeps a heavily vocalised
    # Arabic page from failing this tier before the lexicon check ever runs.
    metrics_text = _TASHKEEL_RE.sub("", text)
    n_chars = len(metrics_text)
    if n_chars == 0:
        return False, 0.0, "empty_page"
    n_alpha_digits = sum(c.isalpha() or c.isdigit() for c in metrics_text)
    n_words = len(metrics_text.split())
    alpha_digit_ratio = n_alpha_digits / n_chars if n_chars else 0.0
    avg_word_len = n_chars / n_words if n_words else 0.0

    if n_chars < settings.ocr.min_chars_per_page:
        return False, alpha_digit_ratio, "too_few_chars"
    if alpha_digit_ratio < 0.5:
        return False, alpha_digit_ratio, "low_alpha_digit_ratio"
    if not (2 <= avg_word_len <= 10):
        return False, alpha_digit_ratio, "bad_avg_word_len"
    return True, alpha_digit_ratio, None


def _fingerprints(text: str) -> tuple[bool, str | None]:
    settings = get_settings()
    if _CID_RUN_RE.search(text):
        return False, "cid_glyphs"
    n_chars = len(text) or 1
    pua_ratio = len(_PUA_RE.findall(text)) / n_chars
    if pua_ratio > settings.ocr.pua_ratio_threshold:
        return False, "private_use_area_glyphs"
    repl_ratio = len(_REPLACEMENT_RE.findall(text)) / n_chars
    if repl_ratio > settings.ocr.replacement_char_ratio_threshold:
        return False, "replacement_char_run"
    return True, None


def _known_word_ratio(text: str, script: str) -> float:
    tokens = _WORD_RE.findall(text)
    if not tokens:
        return 0.0
    known = 0
    for tok in tokens:
        lookup = _normalize_arabic(tok) if script == "ar" else tok
        if zipf_frequency(lookup, script) > 0:
            known += 1
    return known / len(tokens)


def _visual_order_check(text: str, script: str) -> tuple[bool, str | None]:
    """Arabic-only. pypdf sometimes returns shaped, reversed presentation-form
    letters that pass every structural test and index backwards forever.
    Score the token list forward and reversed; a materially higher reversed
    score means the page was mirrored."""
    if script != "ar" or not _ARABIC_PRESENTATION_RE.search(text):
        return True, None
    forward = _known_word_ratio(text, "ar")
    reversed_text = text[::-1]
    backward = _known_word_ratio(reversed_text, "ar")
    if backward > forward + 0.15:
        return False, "reversed_text"
    return True, None


def assess_page(text: str) -> PageQuality:
    settings = get_settings()
    script = classify_script(text)

    ok, score, reason = _structural(text)
    if not ok:
        return PageQuality(valid=False, score=score, reason=reason, script=script)

    ok, reason = _fingerprints(text)
    if not ok:
        return PageQuality(valid=False, score=score, reason=reason, script=script)

    ok, reason = _visual_order_check(text, script)
    if not ok:
        return PageQuality(valid=False, score=score, reason=reason, script=script)

    ratio = _known_word_ratio(text, script)
    if ratio < settings.ocr.min_known_word_ratio:
        return PageQuality(valid=False, score=ratio, reason="low_known_word_ratio", script=script)

    return PageQuality(valid=True, score=ratio, reason=None, script=script)
