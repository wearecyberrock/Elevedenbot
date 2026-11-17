"""Extracts transcription corrections by diffing the dictated text against the corrected text, and returns the
corrected words to add to the dictionary.

Ported from OpenWhispr's src/utils/correctionLearner.js (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr
Team; licence in upstream/LICENSE). OpenWhispr reads the text field after it pastes; Assimilis learns from a
dictation the owner corrects in the dictation card's history.
"""
from __future__ import annotations

import re

# Swapping one everyday word for another ("why" -> "what") is a content edit, not vocabulary; learning it would only
# pad the cleanup prompt. Words under three letters are already dropped, so none are listed here.
COMMON_WORDS = set("""the and for not with you this but his from they say her she will one all would
  there their what out about who get which when make can like time just him know
  take into year your good some could them see other than then now look only come
  over think also back after use two how our work first well way even new want
  because any these give day most are was were been has had did does said went
  made got came took saw knew thought where why here very much many still too again
  off down never every own same another both each few more less last next while
  before through under between should might must being have that its yes okay""".split())


def edit_distance(a: str, b: str) -> int:
    """Levenshtein edit distance between two strings."""
    m, n = len(a), len(b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i
    for j in range(n + 1):
        dp[0][j] = j
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            if a[i - 1] == b[j - 1]:
                dp[i][j] = dp[i - 1][j - 1]
            else:
                dp[i][j] = 1 + min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
    return dp[m][n]


def tokenize(text: str) -> list:
    """Words, with punctuation stripped from their edges."""
    words = (re.sub(r"^[\W]+|[\W]+\Z", "", w) for w in re.split(r"\s+", text))
    return [w for w in words if w]


def find_edited_region(original_text: str, field_value: str) -> str:
    """The part of the corrected text that matches the dictated text. If it only holds that text, all of it."""
    if len(field_value) <= len(original_text) * 1.5:
        return field_value
    if original_text in field_value:
        return original_text
    # Sliding window: find the region with highest word overlap
    orig_words, field_words = tokenize(original_text), tokenize(field_value)
    window = len(orig_words)
    if len(field_words) <= window:
        return field_value
    best_start, best_score = 0, -1
    for i in range(len(field_words) - window + 1):
        matches = sum(1 for j in range(window) if field_words[i + j].lower() == orig_words[j].lower())
        if matches > best_score:
            best_score, best_start = matches, i
    # Require at least 30% word overlap to consider it a match
    if best_score < window * 0.3:
        return field_value
    return " ".join(field_words[best_start:best_start + window])


def find_substitutions(orig_words: list, edited_words: list) -> list:
    """Word-level LCS to find [original word, edited word] substitution pairs."""
    m, n = len(orig_words), len(edited_words)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            if orig_words[i - 1].lower() == edited_words[j - 1].lower():
                dp[i][j] = dp[i - 1][j - 1] + 1
            else:
                dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])
    aligned = []
    i, j = m, n
    while i > 0 or j > 0:
        if i > 0 and j > 0 and orig_words[i - 1].lower() == edited_words[j - 1].lower():
            aligned.insert(0, (orig_words[i - 1], edited_words[j - 1]))
            i, j = i - 1, j - 1
        elif j > 0 and (i == 0 or dp[i][j - 1] >= dp[i - 1][j]):
            aligned.insert(0, (None, edited_words[j - 1]))
            j -= 1
        else:
            aligned.insert(0, (orig_words[i - 1], None))
            i -= 1
    # Consecutive (word, None) + (None, word) = substitution
    subs = []
    for k in range(len(aligned) - 1):
        orig_w, edit_w = aligned[k]
        next_orig, next_edit = aligned[k + 1]
        if orig_w is not None and edit_w is None and next_orig is None and next_edit is not None:
            subs.append((orig_w, next_edit))
    return subs


def extract_corrections(original_text: str, field_value: str, existing_dictionary=None) -> list:
    """The corrected words to add to the dictionary, from a dictation and its corrected version."""
    if not original_text or not field_value or original_text == field_value:
        return []
    edited_region = find_edited_region(original_text, field_value)
    if edited_region == original_text:
        return []
    orig_words, edited_words = tokenize(original_text), tokenize(edited_region)
    if not orig_words or not edited_words:
        return []
    # If more than 50% of words changed, this is a rewrite, not corrections
    subs = find_substitutions(orig_words, edited_words)
    if len(subs) > len(orig_words) * 0.5:
        return []
    dict_set = {w.lower() for w in (existing_dictionary if isinstance(existing_dictionary, list) else [])}
    seen, results = set(), []
    for orig_word, corrected in subs:
        norm = corrected.lower()
        if norm in dict_set or norm in seen or orig_word.lower() == norm or len(corrected) < 3 or norm in COMMON_WORDS:
            continue
        # 0.65 allows phonetic corrections like "Shunade" -> "Sinead" (distance 4/7 = 0.57) while filtering out
        # unrelated word replacements.
        if edit_distance(orig_word.lower(), norm) / max(len(orig_word), len(corrected)) > 0.65:
            continue
        results.append(corrected)
        seen.add(norm)
    return results
