"""Refuses a cleanup that came back as the transcript said twice.

Ported from OpenWhispr's src/utils/cleanupOutput.ts (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr Team;
licence in upstream/LICENSE). One difference: OpenWhispr splits words with Intl.Segmenter, which Python's standard
library doesn't have, so this takes each run of letters and digits as a word. For languages written with spaces the
two agree; for Chinese or Japanese a run of characters counts as one word, which only makes the check looser.
"""
from __future__ import annotations

import re
import unicodedata

CLEANUP_LABEL = re.compile(r"(?:Cleaned transcript:|\*\*Cleaned transcript:\*\*|\*\*Cleaned transcript\*\*:)", re.I)
MESSAGE = "AI cleanup repeated the transcript. The original text was kept."


class CleanupOutputInvalid(ValueError):
    code = "CLEANUP_OUTPUT_INVALID"


def _comparison_tokens(text: str) -> list:
    # Keep contractions as one word when punctuation is discarded.
    normalized = re.sub("['’]", "", unicodedata.normalize("NFKC", text).lower())
    normalized = "".join(" " if unicodedata.category(ch).startswith("P") else ch for ch in normalized)
    return [t for t in re.findall(r"[^\W_]+", normalized)]


def assert_valid_cleanup_output(raw_text: str, output: str) -> None:
    # Collapse stutters ("the the") so they don't read as saying a word twice.
    raw = _comparison_tokens(raw_text)
    original_tokens = [t for i, t in enumerate(raw) if i == 0 or t != raw[i - 1]]
    tokens = []
    for line in re.split(r"\r?\n", output):
        if CLEANUP_LABEL.fullmatch(line.strip()):
            continue
        tokens.extend(_comparison_tokens(line))
    if len(tokens) % 2 or len(tokens) // 2 < 6:
        return
    half = len(tokens) // 2
    copy = tokens[:half]
    if copy != tokens[half:]:
        return
    # A speaker who really said it twice said most of its words twice: each word in the copy uses up two of its
    # occurrences in the raw transcript.
    raw_counts: dict = {}
    for t in original_tokens:
        raw_counts[t] = raw_counts.get(t, 0) + 1
    said_twice = 0
    for t in copy:
        remaining = raw_counts.get(t, 0)
        if remaining < 2:
            continue
        raw_counts[t] = remaining - 2
        said_twice += 1
    if said_twice * 2 > half:
        return
    raise CleanupOutputInvalid(MESSAGE)
