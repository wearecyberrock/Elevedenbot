"""The cleanup-then-translate chain.

Ported from OpenWhispr's src/helpers/translationChain.js (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr
Team; licence in upstream/LICENSE). OpenWhispr awaits its model calls; the World's model call is synchronous here, so
the chain is too. The "cloud" flags are left out: they count OpenWhispr Cloud usage, which Assimilis doesn't have.
"""
from __future__ import annotations


def _normalize_comparable_text(value):
    if not isinstance(value, str):
        return value
    return " ".join(value.strip().split())


def has_text_content(value) -> bool:
    """A whitespace-only reply counts as empty and must never replace existing text."""
    return isinstance(value, str) and len(value.strip()) > 0


def should_run_translate_step(source_language, target_language) -> bool:
    """Skip only when an explicit source language equals the target. "auto" (or empty) always translates."""
    return (source_language or "auto") == "auto" or source_language != target_language


def execute_translation_chain(text, cleanup_reachable, run_cleanup, run_translate, should_translate,
                              on_cleanup_error=None, on_empty_translate=None, on_unchanged_translate=None) -> dict:
    """Step 1 (optional cleanup) soft-fails to the input text; step 2 translates unless should_translate is false.
    translated tracks whether the output really reached the target language."""
    out = text
    translated = False
    if cleanup_reachable:
        try:
            cleaned = run_cleanup(out)
            if has_text_content(cleaned):
                out = cleaned
        except Exception as cleanup_error:            # noqa: BLE001 - the chain soft-fails, as upstream
            if on_cleanup_error:
                on_cleanup_error(cleanup_error)
    if should_translate:
        translate_result = run_translate(out)
        normalized = _normalize_comparable_text(translate_result)
        changed = normalized != _normalize_comparable_text(out)
        if normalized and changed:
            out = translate_result
            translated = True
        elif normalized:
            if on_unchanged_translate:
                on_unchanged_translate()
        elif on_empty_translate:
            on_empty_translate()
    return {"text": out, "translated": translated}


def resolve_translated_text(previous_text, chain_result) -> str:
    """Keep the chain result only when it produced text; an empty result preserves the input."""
    return chain_result["text"] if chain_result and has_text_content(chain_result.get("text")) else previous_text
