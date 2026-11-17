"""Whether a dictation addresses the agent by name ("Hey Assimilis, make this shorter").

Ported from OpenWhispr's src/config/agentDetection.ts (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr Team;
licence in upstream/LICENSE; the original is in upstream/src/config/agentDetection.ts). The rules are OpenWhispr's:

* The name only counts as addressing the agent when it starts the dictation, follows a greeting cue ("hey Jarvis"),
  or opens a new sentence. A mere mention elsewhere ("I showed OpenWhispr to a friend") is dictated content, not a
  command.
* Speech-to-text may split the name across words ("open whispr") or mishear it, so joined windows of up to the
  name's own word count (at least 2) are compared with the name, allowing a few edits by its length.
* Greeting cues are English ones, plus the ones of the dictation's own language.
* Chinese and Japanese transcripts carry no spaces, so their punctuation becomes its ASCII form plus a space and the
  name is set apart before the words are split.

Left out of this port, and why:
* Snippet triggers (a name inside a reserved snippet phrase is the snippet, not an address): Assimilis's dictation
  has no snippets, so there are no trigger ranges to test against.
* stripAgentAddressPreservingFormatting and the character-origin tracking it needs: OpenWhispr uses them for
  selection edits addressed by name; here a selection edit is its own mode and is never addressed by name.
"""
from __future__ import annotations

import re
import unicodedata


def levenshtein_distance(a: str, b: str) -> int:
    m, n = len(a), len(b)
    if m == 0:
        return n
    if n == 0:
        return m
    prev = list(range(n + 1))
    curr = [0] * (n + 1)
    for i in range(1, m + 1):
        curr[0] = i
        for j in range(1, n + 1):
            curr[j] = prev[j - 1] if a[i - 1] == b[j - 1] else 1 + min(prev[j - 1], prev[j], curr[j - 1])
        prev, curr = curr, prev
    return prev[n]


def max_edits_for_length(length: int) -> int:
    if length <= 4:
        return 0
    if length <= 6:
        return 1
    return 2


VOCATIVE_CUES = {"hey", "hi", "hello", "ok", "okay", "yo", "please"}

# Localized vocatives per base dictation language, matched with the same previous-token rule as the English cues.
# Kept short to avoid false positives.
LOCALIZED_VOCATIVE_CUES = {
    "ar": ["يا"],
    "de": ["hallo", "servus"],
    "es": ["oye", "hola", "oiga"],
    "fr": ["hé", "salut"],
    "it": ["ehi", "ei", "ciao", "scusa"],
    "ja": ["ねぇ", "ねえ", "ヘイ"],
    "pt": ["ei", "olá"],
    "ru": ["привет", "эй", "слушай"],
    "zh": ["嘿", "你好", "喂"],
}
LOCALIZED_CUE_SETS = {lang: set(cues) for lang, cues in LOCALIZED_VOCATIVE_CUES.items()}

CJK_PUNCTUATION_MAP = {
    "、": ", ", "。": ". ", "！": "! ", "？": "? ", "，": ", ", "；": "; ", "：": ": ",
    "（": " (", "）": ") ", "「": ' "', "」": '" ', "『": ' "', "』": '" ',
}
_CJK_PUNCTUATION_RE = re.compile("[" + "".join(CJK_PUNCTUATION_MAP) + "]")
_CJK = "぀-ヿ㐀-䶿一-鿿"
_CJK_TO_LATIN_RE = re.compile(f"([{_CJK}])(?=[A-Za-z0-9])")
_LATIN_TO_CJK_RE = re.compile(f"([A-Za-z0-9])(?=[{_CJK}])")
_TOKEN_PUNCTUATION_RE = re.compile(r"[.,!?;:'\"()،؛؟]")
SEPARATE_ADDRESS_PUNCTUATION = {",", "،"}
_SENTENCE_END_RE = re.compile(r"[.!?…][\"')\]]*$")


def normalize_cjk_transcript(nfc_transcript: str, agent_name: str) -> str:
    text = re.sub(re.escape(agent_name), lambda m: f" {m.group(0)} ", nfc_transcript, flags=re.I)
    text = _CJK_PUNCTUATION_RE.sub(lambda m: CJK_PUNCTUATION_MAP.get(m.group(0), m.group(0)), text)
    text = _CJK_TO_LATIN_RE.sub(lambda m: m.group(1) + " ", text)
    return _LATIN_TO_CJK_RE.sub(lambda m: m.group(1) + " ", text)


def base_language_of(language) -> str | None:
    """Cues gate on a resolved language; "auto", unknown codes and junk fail closed to English-only."""
    if not isinstance(language, str):
        return None
    lang = language.strip().lower()
    if not lang or lang == "auto":
        return None
    return lang.split("-")[0]


def is_addressed_at(index: int, words: list, raw_words: list, localized_cues: set) -> bool:
    if index == 0:
        return True
    prev = words[index - 1]
    if prev in VOCATIVE_CUES or prev in localized_cues:
        return True
    return bool(_SENTENCE_END_RE.search(raw_words[index - 1]))


def locate_agent_address(transcript: str, agent_name: str, language=None):
    """{"start", "end", "raw_words"}: the words to drop (the cue, when one precedes the name, to one past the name
    and its comma), or None when the agent isn't addressed."""
    name = (agent_name or "").strip()
    if not name or len(name) < 2:
        return None
    base = base_language_of(language)
    localized_cues = LOCALIZED_CUE_SETS.get(base, set()) if base else set()
    normalize_cjk = base in ("ja", "zh")
    detection_name = unicodedata.normalize("NFC", name) if normalize_cjk else name
    source = (normalize_cjk_transcript(unicodedata.normalize("NFC", transcript), detection_name)
              if normalize_cjk else transcript)

    name_lower = re.sub(r"\s+", "", detection_name.lower())
    raw_words = re.findall(r"\S+", source)
    words = [_TOKEN_PUNCTUATION_RE.sub("", w).lower() for w in raw_words]

    max_edits = max_edits_for_length(len(name_lower))
    max_span = max(2, len(detection_name.split()))
    for i in range(len(words)):
        cue_before = i > 0 and (words[i - 1] in VOCATIVE_CUES or words[i - 1] in localized_cues)
        joined = ""
        for span in range(max_span):
            if i + span >= len(words):
                break
            joined += words[i + span]
            if abs(len(joined) - len(name_lower)) > max_edits:
                continue
            if levenshtein_distance(joined, name_lower) <= max_edits and is_addressed_at(i, words, raw_words, localized_cues):
                name_end = i + span + 1
                address_end = name_end + 1 if name_end < len(raw_words) and raw_words[name_end] in SEPARATE_ADDRESS_PUNCTUATION else name_end
                return {"start": i - 1 if cue_before else i, "end": address_end, "raw_words": raw_words}
    return None


def detect_agent_name(transcript: str, agent_name: str, language=None) -> bool:
    return locate_agent_address(transcript, agent_name, language) is not None


def strip_agent_address(transcript: str, agent_name: str, language=None) -> str:
    """Removes the address ("Hey Aria,") so a command reads as the command itself. Returns the transcript unchanged
    when no address is found or when stripping would leave nothing."""
    address = locate_agent_address(transcript, agent_name, language)
    if not address:
        return transcript
    raw = address["raw_words"]
    remaining = " ".join(raw[:address["start"]] + raw[address["end"]:]).strip()
    return remaining or transcript
