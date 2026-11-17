"""The cleanup and translate prompts, from OpenWhispr's own English prompt bundle.

Ported from OpenWhispr's src/config/prompts/index.ts (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr Team;
licence in upstream/LICENSE). The prompt text is not retyped: it is read from upstream/src/locales/en/prompts.json,
OpenWhispr's file as it is. Not ported: other locales (Assimilis's settings are English), the per-language
instruction (Assimilis doesn't ask the speaker's language), and teammates' shared dictionary hints (the World's
dictionary is one list everyone shares, so it goes in as the user's own words).
"""
from __future__ import annotations

import json
from pathlib import Path

_BUNDLE = Path(__file__).resolve().parent / "upstream" / "src" / "locales" / "en" / "prompts.json"
PROMPTS = json.loads(_BUNDLE.read_text(encoding="utf-8"))
PROMPT_KEYS = {"cleanup": "cleanupPrompt", "dictationAgent": "fullPrompt", "translate": "translatePrompt"}


def append_dictionary_suffix(prompt: str, custom_dictionary=None) -> str:
    words = [w for w in (custom_dictionary or []) if str(w).strip()]
    if not words:
        return prompt
    return prompt + PROMPTS["dictionarySuffix"] + ", ".join(words)


def resolve_prompt(kind: str, agent_name: str | None = None, custom_dictionary=None,
                   target_language_label: str | None = None) -> str:
    template = PROMPTS[PROMPT_KEYS[kind]]
    name = (agent_name or "").strip() or "Assistant"
    prompt = template.replace("{{agentName}}", name)
    if target_language_label:
        prompt = prompt.replace("{{targetLanguage}}", target_language_label)
    return append_dictionary_suffix(prompt, custom_dictionary)


def wrap_cleanup_transcript(text: str) -> str:
    """The cleanup prompt tells the model its input arrives between <transcript> tags; the trailing line re-anchors
    the output contract right after the transcript, where models weight instructions most."""
    return f"<transcript>\n{text}\n</transcript>\n\nOutput only the cleaned transcript."
