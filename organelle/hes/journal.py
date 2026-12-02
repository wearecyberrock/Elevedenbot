"""Living Journal: structured personal journaling and deterministic signal extraction.

Entries can come from `/hes` dashboard, HES Mobile (online or offline queue), or any
conversation with Assimilis via the `journal` op. No API keys or passwords are ever stored.
"""
from __future__ import annotations

import re

SECRET_RE = re.compile(
    r"AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}"
    r"|sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}"
    r"|\b(?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*\S{6,}",
    re.I,
)

POSITIVE_WORDS = {
    "focused", "proud", "locked in", "energized", "confident", "calm", "disciplined",
    "great", "good", "strong", "clean", "productive", "crushed", "grateful", "happy",
    "sharp", "consistent", "peaceful", "motivated", "won", "pr", "progress",
}
NEGATIVE_WORDS = {
    "tired", "exhausted", "anxious", "stressed", "relapsed", "slipped", "lazy", "wasted",
    "angry", "sad", "depressed", "lonely", "distracted", "scrolled", "binged", "skipped",
    "failed", "guilty", "ashamed", "broke", "overwhelmed", "unfocused", "procrastinated",
}

TRIGGER_PATTERNS = (
    ("late_night", re.compile(r"\b(?:late\s*night|2\s*am|3\s*am|1\s*am|midnight|stayed\s+up|couldn'?t\s+sleep)\b", re.I)),
    ("doomscrolling", re.compile(r"\b(?:scroll(?:ed|ing)|tiktok|reels|shorts|instagram|youtube\s+binge|twitter|doomscroll)\b", re.I)),
    ("porn_urge", re.compile(r"\b(?:porn|nsfw|relaps(?:e|ed)|urge|lust|fap|pmo)\b", re.I)),
    ("stress", re.compile(r"\b(?:stress(?:ed)?|overwhelm(?:ed)?|anxious|anxiety|pressure|panic)\b", re.I)),
    ("boredom", re.compile(r"\b(?:bored|boredom|nothing\s+to\s+do|aimless)\b", re.I)),
    ("fatigue", re.compile(r"\b(?:tired|exhausted|sleep\s*deprived|burnt\s*out|no\s+sleep|groggy)\b", re.I)),
    ("social_friction", re.compile(r"\b(?:argued|argument|awkward|rejected|conflict|lonely|isolated|ignored)\b", re.I)),
    ("impulse_spend", re.compile(r"\b(?:impulse|overspent|wasted\s+money|fast\s+food|delivery|uber\s*eats|kfc)\b", re.I)),
    ("procrastination", re.compile(r"\b(?:procrastinat(?:ed|ing)|put\s+off|avoided|skipped\s+class|skipped\s+gym)\b", re.I)),
)

DOMAIN_PATTERNS = (
    ("gym", re.compile(r"\b(?:gym|lift(?:ed|ing)?|bench\s*press|squat|deadlift|hypertrophy|workout|weight\s*training|push\s+day|pull\s+day|leg\s+day|barbell|dumbbell|creatine|protein\s+shake|bulking|cutting|calisthenics)\b", re.I)),
    ("looksmaxing", re.compile(r"\b(?:skincare|cleanser|moisturizer|sunscreen|retinol|haircut|grooming|jawline|posture|mewing|looksmax|hydration|water\s+intake|outfit|style|cologne|barber)\b", re.I)),
    ("study", re.compile(r"\b(?:study(?:ing)?|studied|exam|lecture|assignment|course|university|college|comp\d{3,4}|flashcards|anki|revision|homework|class)\b", re.I)),
    ("coding", re.compile(r"\b(?:cod(?:e|ed|ing)|programming|github|deploy(?:ed)?|python|javascript|typescript|rust|kotlin|react|bug|refactor|shipped|build)\b", re.I)),
    ("social", re.compile(r"\b(?:talked\s+to|approached|conversation|eye\s+contact|date|dating|friends|networking|called|voice\s+call|social\s+rep|charisma|confident\s+speaking|public\s+speaking)\b", re.I)),
    ("wealth", re.compile(r"\b(?:money|budget|saving|savings|income|client|invoice|business|invest(?:ed|ing)?|revenue|salary|profit|side\s+hustle|debt|spent)\b", re.I)),
    ("sleep", re.compile(r"\b(?:sleep|slept|bedtime|woke\s+up|insomnia|nap|circadian|8\s*hours|alarm)\b", re.I)),
    ("faith", re.compile(r"\b(?:pray(?:ed|er|ing)?|bible|scripture|church|fasting|gratitude|righteous|integrity|discipline|meditat(?:ed|ion))\b", re.I)),
    ("reading", re.compile(r"\b(?:read(?:ing)?\s+\d+\s+pages|book|chapter|non-?fiction|audiobook)\b", re.I)),
    ("nutrition", re.compile(r"\b(?:calories|macros|meal\s+prep|protein|clean\s+eating|junk\s+food|fast\s+food|diet|cut|bulk)\b", re.I)),
)

PEOPLE_RE = re.compile(r"\b(?:with|called|met|texted|talked\s+to|helped|argued\s+with)\s+([A-Z][a-z]{2,18})\b")
STOP_NAMES = {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
              "January", "February", "March", "April", "May", "June", "July", "August",
              "September", "October", "November", "December", "God", "System", "Assimilis", "Today", "Tomorrow"}


def _clean_list(values, limit=12, max_len=48):
    out = []
    seen = set()
    for v in values or ():
        s = re.sub(r"\s+", " ", str(v or "")).strip()[:max_len]
        if not s:
            continue
        k = s.lower()
        if k not in seen:
            seen.add(k)
            out.append(s)
        if len(out) >= limit:
            break
    return out


def _estimate_mood(text: str) -> int:
    low = text.lower()
    pos = sum(1 for w in POSITIVE_WORDS if w in low)
    neg = sum(1 for w in NEGATIVE_WORDS if w in low)
    score = 3 + (1 if pos >= 1 else 0) + (1 if pos >= 3 else 0) - (1 if neg >= 1 else 0) - (1 if neg >= 3 else 0)
    return max(1, min(5, score))


def _estimate_energy(text: str) -> int:
    low = text.lower()
    if any(w in low for w in ("exhausted", "burnt out", "no sleep", "dead tired", "crashed")):
        return 1
    if any(w in low for w in ("tired", "sleepy", "low energy", "groggy", "sluggish")):
        return 2
    if any(w in low for w in ("energized", "pumped", "high energy", "locked in", "crushed", "unstoppable")):
        return 5
    if any(w in low for w in ("focused", "sharp", "strong", "solid", "good workout")):
        return 4
    return 3


def analyze_entry(
    raw_text: str,
    *,
    summary: str | None = None,
    mood: int | None = None,
    energy: int | None = None,
    tags: list[str] | None = None,
    triggers: list[str] | None = None,
    people: list[str] | None = None,
    lessons: list[str] | None = None,
    domains: list[str] | None = None,
    adapted_ops: list[dict] | None = None,
) -> dict:
    """Normalize and enrich a journal entry without requiring an LLM call."""
    text = str(raw_text or "").strip()
    if not text:
        raise ValueError("Journal entry text is required")
    if len(text) > 8000:
        raise ValueError("Journal entry must be 8000 characters or fewer")
    if SECRET_RE.search(text):
        raise ValueError("Journal entry appears to contain a secret, key, or password; remove it first")

    detected_triggers = [name for name, pat in TRIGGER_PATTERNS if pat.search(text)]
    detected_domains = [name for name, pat in DOMAIN_PATTERNS if pat.search(text)]
    detected_people = [m.group(1) for m in PEOPLE_RE.finditer(text) if m.group(1) not in STOP_NAMES]

    if mood is None:
        mood_val = _estimate_mood(text)
    else:
        if isinstance(mood, bool) or not isinstance(mood, (int, float)) or not 1 <= int(mood) <= 5:
            raise ValueError("mood must be 1 to 5")
        mood_val = int(mood)

    if energy is None:
        energy_val = _estimate_energy(text)
    else:
        if isinstance(energy, bool) or not isinstance(energy, (int, float)) or not 1 <= int(energy) <= 5:
            raise ValueError("energy must be 1 to 5")
        energy_val = int(energy)

    merged_domains = _clean_list(list(domains or []) + detected_domains, limit=8, max_len=32)
    merged_tags = _clean_list(list(tags or []) + merged_domains, limit=12, max_len=32)
    merged_triggers = _clean_list(list(triggers or []) + detected_triggers, limit=10, max_len=40)
    merged_people = _clean_list(list(people or []) + detected_people, limit=10, max_len=32)
    merged_lessons = _clean_list(list(lessons or []), limit=6, max_len=240)

    clean_summary = re.sub(r"\s+", " ", str(summary or "")).strip()[:280]
    if not clean_summary:
        first_line = re.split(r"(?<=[.!?])\s+|\n+", text, maxsplit=1)[0].strip()
        clean_summary = (first_line[:197] + "...") if len(first_line) > 200 else first_line

    return {
        "raw_text": text,
        "summary": clean_summary,
        "mood": mood_val,
        "energy": energy_val,
        "tags": [t.lower() for t in merged_tags],
        "domains": [d.lower() for d in merged_domains],
        "triggers": [t.lower() for t in merged_triggers],
        "people": merged_people,
        "lessons": merged_lessons,
        "adapted_ops": list(adapted_ops or [])[:10],
    }
