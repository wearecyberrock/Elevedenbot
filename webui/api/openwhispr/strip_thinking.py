"""Strips <think>...</think> blocks (including unterminated ones) emitted by reasoning models.

Ported from OpenWhispr's src/helpers/stripThinking.js (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr Team;
licence in upstream/LICENSE). Innermost closed pairs are removed first so nested blocks cannot leave a stray </think>,
then a trailing unterminated <think> is removed, and finally any orphan </think> tags are stripped.
"""
from __future__ import annotations

import re

_INNERMOST_CLOSED = re.compile(r"<think>(?:(?!<think>)[\s\S])*?</think>", re.I)


def strip_thinking_tags(text):
    if not isinstance(text, str):
        return text
    out = text
    nxt = _INNERMOST_CLOSED.sub("", out, count=1)
    while nxt != out:
        out = nxt
        nxt = _INNERMOST_CLOSED.sub("", out, count=1)
    nxt = re.sub(r"<think>[\s\S]*\Z", "", nxt, flags=re.I)
    return re.sub(r"</think>", "", nxt, flags=re.I).strip()
