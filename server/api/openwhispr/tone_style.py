"""Tone & Style: the tone dictation cleanup writes in, picked per kind of app.

Ported from OpenWhispr's src/config/toneStyle.ts and src/config/prompts/toneStyle.ts (commit 1611a290440c, MIT,
Copyright (c) 2024 OpenWhispr Team; licence in upstream/LICENSE). The tone rules and every sentence are OpenWhispr's,
word for word. Not ported: buildWritingStyleBlock (OpenWhispr's chat assistant; Assimilis's chat has its own).

Upstream's note on the rules, kept: Cleanup wraps each rule into the exact TONE_INSTRUCTIONS sentences of
openwhispr-api's lib/prompts.ts (with APP_CATEGORY_INSTRUCTIONS and TONE_PRIORITY_INSTRUCTION copied verbatim below),
which Cloud cleanup appends for the same `tone` and `appCategory`. English in every locale, as on the server.
"""
from __future__ import annotations

import json

TONE_APP_CATEGORIES = ["personal", "work", "email", "other"]
DICTATION_TONES = ["formal", "casual", "very_casual", "excited"]

TONE_OPTIONS = {
    "personal": ["formal", "casual", "very_casual"],
    "work": ["formal", "casual", "excited"],
    "email": ["formal", "casual", "excited"],
    "other": ["formal", "casual", "excited"],
}

# The design's preselected picks.
DEFAULT_TONE_STYLES = {
    "personal": "casual",
    "work": "formal",
    "email": "formal",
    "other": "formal",
}

TONE_RULES = {
    "formal":
        "formal and polished. Use complete sentences with standard capitalization and full punctuation, spell out "
        "informal contractions where the result still reads as natural written language (in English: I will, do "
        "not), but keep a contraction in a question or fixed phrase where spelling it out would be ungrammatical or "
        "stilted (in English: Don't you think?, Let's go), and keep any the language's grammar requires, and leave "
        "out slang, filler, texting shorthand, emoji and em dashes.",
    "casual":
        "casual and friendly, like a quick note to a colleague. Use the language's everyday contractions (in "
        "English: I'll, it's, don't) and everyday wording, standard capitalization and light punctuation with no "
        "semicolons or em dashes; a final period can be dropped.",
    "very_casual":
        "very casual, like texting a friend. Write in all lowercase and keep punctuation light: a question still ends "
        "with a question mark, but drop the final period and never use em dashes. Use texting shorthand common in "
        "the output language only where it stands for the exact words (in English: \"u\" for you, \"lmk\" for let me "
        "know).",
    "excited":
        "upbeat and enthusiastic. Use standard capitalization and warm, energetic wording, and end positive or "
        "friendly sentences with an exclamation mark, without overdoing it. Use commas or periods, never semicolons "
        "or em dashes, and no emoji.",
}

APP_CATEGORY_INSTRUCTIONS = {
    "personal": "The text is a personal chat message.",
    "work": "The text is a work chat message.",
    "email":
        "The text is an email. Keep a dictated greeting, paragraphs and sign-off on their own lines, and never add a "
        "greeting or sign-off that was not dictated.",
}

TONE_PRIORITY_INSTRUCTION = (
    "This tone overrides any instruction to keep the speaker's tone, voice, style, wording or formality, and it sets "
    "capitalization and punctuation; names, acronyms and dictionary terms keep their exact spelling and "
    "capitalization. It never changes meaning or intent. Every other cleanup rule still applies.")

WRITING_KINDS = {
    "personal": {"label": "Personal messages", "examples": "texts, WhatsApp, iMessage, Telegram, Instagram",
                 "style": "personal message", "destination": "a personal messaging app"},
    "work": {"label": "Work messages", "examples": "Slack, Teams, Google Chat, LinkedIn",
             "style": "work message", "destination": "a work chat app"},
    "email": {"label": "Emails", "examples": "any email, including an email_draft body",
              "style": "email", "destination": "an email app"},
    "other": {"label": "Everything else", "examples": "posts, notes, documents, issues and comments",
              "style": "general writing", "destination": "an app other than chat or email"},
}

# Cleanup's priority sentence keeps these exact under any tone; the chat and selection edits use the rules without
# it, so they say it themselves.
KEEP_NAMES = "Names, acronyms and dictionary terms keep their exact spelling and capitalization."

# IDEs and terminals count as "other", so a rewrite there is often code.
KEEP_CODE = "A tone applies to prose only: code and commands, with their strings and comments, are never restyled."


def _tone_instruction(tone: str) -> str:
    return f"Apply this tone: {TONE_RULES[tone]} Restyle only; do not add or remove information."


def normalize_tone_styles(value) -> dict:
    """Reads the stored JSON (or a dict), keeping only tones offered for each category."""
    if isinstance(value, dict):
        parsed = value
    else:
        try:
            parsed = json.loads(value)
        except (TypeError, ValueError):
            parsed = None
    stored = parsed if isinstance(parsed, dict) else {}
    return {c: stored[c] if stored.get(c) in TONE_OPTIONS[c] else DEFAULT_TONE_STYLES[c] for c in TONE_APP_CATEGORIES}


def resolve_dictation_tone_style(tone_styles: dict, app_category) -> dict:
    """What one dictation's cleanup is told: the app's category and the tone picked for it."""
    category = app_category if app_category in TONE_APP_CATEGORIES else "other"
    return {"appCategory": category, "tone": tone_styles[category]}


def append_tone_style_suffix(prompt: str, tone_style) -> str:
    """Appended last, after the language and dictionary suffixes, as OpenWhispr's server does."""
    if not tone_style:
        return prompt
    instruction = " ".join(s for s in (APP_CATEGORY_INSTRUCTIONS.get(tone_style["appCategory"]),
                                       _tone_instruction(tone_style["tone"]),
                                       TONE_PRIORITY_INSTRUCTION) if s)
    return f"{prompt}\n\n{instruction}"


def selection_edit_tone_sentence(tone_style: dict) -> str:
    """For an in-place edit of selected text: only a rewrite the user asked for without a tone takes the style of the
    app the selection is in."""
    return (f"If the instruction asks you to rewrite, reword or draft the text and names no tone, write it in the "
            f"user's {WRITING_KINDS[tone_style['appCategory']]['style']} style: {TONE_RULES[tone_style['tone']]} "
            f"{KEEP_NAMES} {KEEP_CODE}")
