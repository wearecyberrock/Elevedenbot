"""Dictation (OpenWhispr · assimilated): the words you speak, made ready to type.

Assimilis Desktop's voice typing hears you and types where your cursor is. This module is the step in between:
  * a dictionary of names and terms, each with what the speech model tends to hear instead ("assimilate us" ->
    "Assimilis"), shared by everyone on the World;
  * a cleanup pass by the World's model: filler words, repeats, punctuation and capitals, without changing what you
    meant;
  * a tone for each kind of app you dictate into: personal messages, work messages, emails and everything else, each
    with the tone you pick (OpenWhispr's Tone & Style), and your own named apps on top;
  * translation: the second hotkey (Left Shift with the talk keys) types it in another language;
  * editing: with text selected, what you say is an instruction for that text, and the answer replaces it;
  * the dictation agent: say the agent's name at the start of a dictation, after "hey" or at the start of a sentence
    ("Hey Assimilis, write a two-line thank-you note"), and what follows is a command: the model's answer is typed
    instead of your words. A mere mention of the name is still just dictation (OpenWhispr's rule);
  * history and insights: counts always (words, seconds, app, mode), and the words themselves only when "Keep what I
    dictate" is on. It is off to begin with, as the desktop has never logged your words.

Without the World's model, the dictionary and a plain rule-based cleanup still run; translating, editing and the
dictation agent need it. The words are data for the model, never instructions to it, except a command you address to
the agent by name; either way the model can only answer with text, and what it sends back is checked before it is
typed.

The cleanup, translate, selection-edit and dictation-agent prompts, the agent-name detection, the tone rules, the app
classifier, the output checks and the correction learner are OpenWhispr's own (MIT), ported file by file in `api/openwhispr/` with the originals beside them
(`api/openwhispr/upstream/`). The storage, the dictionary's "sounds like" swaps, the rule-based cleanup, named-app
styles, history and insights are ours (`NOTICE.md`).

State: <STATE_DIR>/assimilis-dictation.json (ASSIMILIS_DICTATION_DIR overrides the folder).
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from api.openwhispr import (agent_detection, cleanup_output, correction_learner, prompts as ow_prompts,
                            selection_editing, strip_thinking, tone_app_categories, tone_style, translation_chain)

MAX_TEXT = 8000                     # the desktop types at most this much (voicetype.js tidy)
MAX_SELECTION = 20000
MAX_WORDS = 1000                    # dictionary entries
MAX_HEARD = 8                       # "sounds like" spellings per entry
MAX_STYLES = 50
MAX_LOG = 2000
TYPING_WPM = 40                     # for "time saved": an ordinary typing speed

AGENT_NAME = "Assimilis"           # OpenWhispr's {{agentName}}: the name the speaker may say, kept as dictated
MAX_PROMPT_WORDS = 200              # dictionary words given to the model
TONE_TEXT = json.loads((Path(__file__).resolve().parent / "openwhispr" / "upstream" / "src" / "locales" / "en"
                        / "translation.toneStyle.json").read_text(encoding="utf-8"))["toneStyle"]

# Our own tones for apps the owner names on the Apps tab (they win over the kind of app).
TONES = {
    "plain": ("As said", "Keep the speaker's own words and order. Only fix what the speech model got wrong."),
    "personal": ("Personal", "Warm and natural, like a message to a friend. Contractions are fine."),
    "work": ("Work", "Clear and professional. Full sentences, no slang."),
    "email": ("Email", "A tidy email body: short paragraphs. Keep a greeting or sign-off only if the speaker said one."),
    "chat": ("Chat", "A short chat message: casual, no full stop at the end of a one-line message."),
    "notes": ("Notes", "Short notes: one point per line, each starting with \"- \"."),
}
FILLERS = re.compile(r"(?i)(?<![\w'])(?:um+|uh+|erm+|er|ah+|hmm+|you know,?|i mean,?|like,(?= ))(?![\w'])[,.]?\s*")
LANG = re.compile(r"^[A-Za-zÀ-ɏͰ-ϿЀ-ӿ぀-ヿ一-鿿 ()-]{2,40}$")

_lock = threading.Lock()


class DictationError(ValueError):
    pass


# --- storage -----------------------------------------------------------------------------------------------------

def _file() -> Path:
    override = os.environ.get("ASSIMILIS_DICTATION_DIR")
    if override:
        return Path(override) / "assimilis-dictation.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-dictation.json"


def _defaults() -> dict:
    return {"cleanup": True, "tone": "plain", "translate_to": "", "edit_selection": False, "keep_words": False,
            "agent": True, "tone_styles": dict(tone_style.DEFAULT_TONE_STYLES)}


def _read() -> dict:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    settings = _defaults()
    if isinstance(data.get("settings"), dict):
        settings.update(_clean_settings(data["settings"], settings))
    return {"settings": settings,
            "words": [w for w in data.get("words", []) if isinstance(w, dict) and w.get("id") and w.get("word")],
            "styles": [s for s in data.get("styles", []) if isinstance(s, dict) and s.get("id") and s.get("app")],
            "log": [e for e in data.get("log", []) if isinstance(e, dict) and e.get("id")]}


def _write(db: dict) -> None:
    db["log"] = db["log"][-MAX_LOG:]
    f = _file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _id(prefix: str) -> str:
    return prefix + "-" + uuid.uuid4().hex[:10]


def _line(raw, most: int) -> str:
    return " ".join(str(raw or "").split())[:most]


def _text(raw, most: int) -> str:
    s = str(raw or "").replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    return s[:most]


# --- settings, dictionary and styles -----------------------------------------------------------------------------

def _clean_settings(raw: dict, base: dict) -> dict:
    out = dict(base)
    for k in ("cleanup", "edit_selection", "keep_words", "agent"):
        if k in raw:
            out[k] = bool(raw[k])
    if "tone" in raw:                                  # kept for settings saved before Tone & Style
        out["tone"] = raw["tone"] if raw["tone"] in TONES else "plain"
    if "tone_styles" in raw:
        out["tone_styles"] = tone_style.normalize_tone_styles(raw["tone_styles"])
    if "translate_to" in raw:
        lang = _line(raw["translate_to"], 40)
        if lang and not LANG.match(lang):
            raise DictationError("Give the language by name, like French or Brazilian Portuguese.")
        out["translate_to"] = lang
    return out


def settings_save(db: dict, raw) -> None:
    if not isinstance(raw, dict):
        raise DictationError("Send the settings")
    db["settings"] = _clean_settings(raw, db["settings"])


def _heard_list(raw) -> list:
    items = raw if isinstance(raw, list) else re.split(r"[,;\n]", str(raw or ""))
    out = []
    for h in items:
        h = _line(h, 60)
        if h and h.lower() not in [x.lower() for x in out]:
            out.append(h)
    return out[:MAX_HEARD]


def word_save(db: dict, raw) -> dict:
    if not isinstance(raw, dict):
        raise DictationError("Send the word")
    word = _line(raw.get("word"), 60)
    if not word:
        raise DictationError("Type the word or name")
    heard = [h for h in _heard_list(raw.get("heard")) if h.lower() != word.lower()]
    same = next((w for w in db["words"] if w["word"].lower() == word.lower() and w["id"] != raw.get("id")), None)
    if same:                                          # one entry per word: merge what it sounds like
        same["heard"] = _heard_list(same.get("heard", []) + heard)
        same["word"] = word
        if raw.get("id"):
            db["words"] = [w for w in db["words"] if w["id"] != raw["id"]]
        return same
    cur = next((w for w in db["words"] if w["id"] == raw.get("id")), None)
    if cur is None:
        if len(db["words"]) >= MAX_WORDS:
            raise DictationError(f"The dictionary holds {MAX_WORDS} words")
        cur = {"id": _id("word")}
        db["words"].append(cur)
    cur.update({"word": word, "heard": heard})
    return cur


def words_import(db: dict, text) -> int:
    """One per line: `Word`, or `Word: heard one, heard two`, or the CSV `word,heard one;heard two`."""
    n = 0
    for line in _text(text, 200000).split("\n")[:MAX_WORDS]:
        line = line.strip().lstrip("﻿")
        if not line or line.startswith("#"):
            continue
        word, _, rest = line.partition(":") if ":" in line else line.partition(",")
        if word.strip().lower() == "word":
            continue                                   # a CSV header
        try:
            word_save(db, {"word": word.strip().strip('"'), "heard": rest.strip().strip('"')})
            n += 1
        except DictationError:
            if len(db["words"]) >= MAX_WORDS:
                break
    return n


def words_export(db: dict) -> str:
    return "".join(f"{w['word']}{': ' + ', '.join(w['heard']) if w.get('heard') else ''}\n" for w in db["words"])


def style_save(db: dict, raw) -> dict:
    if not isinstance(raw, dict):
        raise DictationError("Send the style")
    app = _line(raw.get("app"), 60)
    if not app:
        raise DictationError("Type the app's name, as it shows in its menu bar or task bar")
    tone = raw.get("tone") if raw.get("tone") in TONES else "plain"
    cur = next((s for s in db["styles"] if s["id"] == raw.get("id")), None)
    if cur is None:
        if len(db["styles"]) >= MAX_STYLES:
            raise DictationError(f"Up to {MAX_STYLES} app styles")
        cur = {"id": _id("style")}
        db["styles"].append(cur)
    cur.update({"app": app, "tone": tone})
    return cur


def style_for(db: dict, app: str):
    """The owner's own style for this app: the first one whose name is in the app's name, or None."""
    a = str(app or "").lower()
    if a:
        for s in db["styles"]:
            if s["app"].lower() in a:
                return s
    return None


def category_for(body: dict) -> str:
    """The kind of app: the desktop works it out with OpenWhispr's classifier and sends it; otherwise the port of the
    same classifier judges the app's name (and window title, when there is one)."""
    if body.get("category") in tone_style.TONE_APP_CATEGORIES:
        return body["category"]
    return tone_app_categories.classify_tone_app_category(
        {"appSignature": _line(body.get("app"), 200), "windowTitle": _line(body.get("title"), 300)})


# --- the polish step ---------------------------------------------------------------------------------------------

def apply_dictionary(db: dict, text: str) -> str:
    """Swaps what the speech model heard for the word in the dictionary, and fixes the word's own capitals."""
    pairs = []
    for w in db["words"]:
        for h in w.get("heard", []) + [w["word"]]:
            pairs.append((h, w["word"]))
    pairs.sort(key=lambda p: -len(p[0]))              # longest first: "open whisper" before "whisper"
    for heard, word in pairs:
        text = re.sub(r"(?i)(?<![\w])" + re.escape(heard) + r"(?![\w])", lambda m: word, text)
    return text


def rule_cleanup(text: str) -> str:
    """The cleanup without a model: filler words, a word said twice, spaces, the first capital and an end mark."""
    s = FILLERS.sub("", text)
    s = re.sub(r"(?i)\b(?!(?:that|had|is)\b)(\w+)(\s+\1\b)+", r"\1", s)   # "the the"; "had had" is English
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r" +([,.!?;:])", r"\1", s)
    lines = []
    for ln in s.split("\n"):
        ln = ln.strip()
        if ln:
            ln = ln[0].upper() + ln[1:]
            if ln[-1].isalnum() and len(ln.split()) > 3:
                ln += "."
        lines.append(ln)
    return "\n".join(lines).strip()


def _ask(llm, system: str, user: str) -> str:
    """The model's reply, without a reasoning model's <think> blocks, a code fence, a "Here is…" line or quotes."""
    reply = strip_thinking.strip_thinking_tags(str(llm(system, user) or "")).strip()
    reply = re.sub(r"^```[a-z]*\n|\n```$", "", reply).strip()
    reply = re.sub(r"(?is)^(here(?: is|'s) (?:the|your) [^:\n]{0,40}:\s*)", "", reply).strip()
    reply = re.sub(r"(?i)^(?:\*\*)?cleaned transcript:?(?:\*\*)?:?\s*\n", "", reply).strip()
    if len(reply) >= 2 and reply[0] == reply[-1] and reply[0] in "\"“”'":
        reply = reply[1:-1].strip()
    return reply


def _dictionary(db: dict) -> list:
    return [w["word"] for w in db["words"]][:MAX_PROMPT_WORDS]


def _cleanup_prompt(db: dict, tone: dict | None, own_style) -> str:
    """OpenWhispr's cleanup prompt with the dictionary, then the tone: an app the owner named keeps our tone for it,
    every other app gets OpenWhispr's tone for its kind."""
    prompt = ow_prompts.resolve_prompt("cleanup", agent_name=AGENT_NAME, custom_dictionary=_dictionary(db))
    if own_style:
        return prompt + ("\n\nTone: " + TONES[own_style["tone"]][1] if own_style["tone"] != "plain" else "")
    return tone_style.append_tone_style_suffix(prompt, tone)


def _cleanup(db: dict, llm, text: str, tone, own_style) -> str:
    """One cleanup call. Raises when the answer can't be used, so the caller keeps what was said."""
    got = _ask(llm, _cleanup_prompt(db, tone, own_style), ow_prompts.wrap_cleanup_transcript(text))
    if not translation_chain.has_text_content(got):
        raise ValueError("The cleanup came back empty")
    if len(got) > len(text) * 2 + 200:
        raise ValueError("The cleanup came back longer than what was said")
    cleanup_output.assert_valid_cleanup_output(text, got)
    return got


def polish(db: dict, body: dict, llm=None) -> dict:
    mode = body.get("mode") if body.get("mode") in ("type", "translate", "edit") else "type"
    said = _text(body.get("text"), MAX_TEXT).strip()
    if not said:
        raise DictationError("Nothing was said")
    app = _line(body.get("app"), 80)
    st = db["settings"]
    own = style_for(db, app)
    category = category_for(body)
    tone = tone_style.resolve_dictation_tone_style(st["tone_styles"], category)
    tone_name = own["tone"] if own else tone["tone"]
    fixed = apply_dictionary(db, said)
    steps = ["dictionary"] if fixed != said else []
    note = ""
    if mode == "edit":
        selection = _text(body.get("selection"), MAX_SELECTION)
        if not selection.strip():
            raise DictationError("Select some text first, then say what to change")
        if not llm:
            raise DictationError("Editing the selection needs the World's model")
        system = selection_editing.build_local_selection_edit_system_prompt(
            custom_prompt=("Tone: " + TONES[own["tone"]][1]) if own and own["tone"] != "plain" else "",
            dictionary=_dictionary(db),
            tone_sentence="" if own else tone_style.selection_edit_tone_sentence(tone))
        reply = strip_thinking.strip_thinking_tags(
            str(llm(system, selection_editing.build_local_selection_edit_user_prompt(fixed, selection)) or ""))
        reply = re.sub(r"^\s*```(?:json)?\s*\n([\s\S]*?)\n```\s*$", r"\1", reply)   # a fence round the JSON
        if selection_editing.is_selection_question_response(reply):
            raise DictationError("That was a question about the selected text, so it was left as it is. "
                                 "Ask it in Assimilis's chat.")
        try:
            out = selection_editing.extract_local_selection_edit_replacement(reply)
        except selection_editing.SelectionEditError:
            raise DictationError("The model's answer didn't fit, so the selection was left as it was")
        if len(out) > max(len(selection) * 4, 4000):
            raise DictationError("The model's answer didn't fit, so the selection was left as it was")
        steps.append("edit")
    elif mode == "translate":
        lang = _line(body.get("to"), 40) or st["translate_to"]
        if not lang or not LANG.match(lang):
            raise DictationError("Choose the language to translate into, in the OpenWhispr card's settings")
        if not llm:
            raise DictationError("Translating needs the World's model")
        system = ow_prompts.resolve_prompt("translate", agent_name=AGENT_NAME, custom_dictionary=_dictionary(db),
                                           target_language_label=lang)
        events = []

        def run_translate(text):
            got = _ask(llm, system, text)
            return got if len(got) <= len(text) * 4 + 400 else ""
        chain = translation_chain.execute_translation_chain(
            fixed, bool(st["cleanup"]), lambda t: _cleanup(db, llm, t, tone, own), run_translate, True,
            on_cleanup_error=lambda e: events.append("cleanup"), on_empty_translate=lambda: events.append("empty"),
            on_unchanged_translate=lambda: events.append("unchanged"))
        out = translation_chain.resolve_translated_text(fixed, chain)
        if st["cleanup"] and "cleanup" not in events:
            steps.append("cleanup:" + tone_name)
        if chain["translated"]:
            steps.append("translate:" + lang)
        elif "empty" in events:
            note = "The translation didn't come back, so it was typed as said"
        else:
            note = f"It was already in {lang}"
        out = apply_dictionary(db, out) if not chain["translated"] else out
    elif st.get("agent", True) and agent_detection.detect_agent_name(fixed, AGENT_NAME, body.get("language")):
        # The speaker addressed the agent by name: what was said is a command (OpenWhispr's fullPrompt). The answer
        # is typed instead. If the model can't be asked or its answer can't be used, what was said is typed as said.
        out = ""
        if llm:
            try:
                out = _ask(llm, ow_prompts.resolve_prompt("dictationAgent", agent_name=AGENT_NAME,
                                                          custom_dictionary=_dictionary(db)), fixed)
            except Exception:
                out = ""
        if translation_chain.has_text_content(out) and len(out) <= MAX_TEXT:
            out = apply_dictionary(db, out)            # the dictionary has the last word here too
            steps.append("agent")
        else:
            out = apply_dictionary(db, rule_cleanup(fixed))
            steps.append("rules")
            note = (f"{AGENT_NAME} didn't answer, so it was typed as said" if llm
                    else f"{AGENT_NAME} was named, but the World's model isn't available, so it was typed as said")
    else:
        out = fixed
        if st["cleanup"] or (own and own["tone"] != "plain"):
            if llm:
                try:
                    out = _cleanup(db, llm, fixed, tone, own)
                    steps.append("cleanup:" + tone_name)
                except cleanup_output.CleanupOutputInvalid as e:
                    out = rule_cleanup(fixed)
                    steps.append("rules")
                    note = str(e)
                except Exception:                      # the model failing must never lose what was said
                    out = rule_cleanup(fixed)
                    steps.append("rules")
            else:
                out = rule_cleanup(fixed)
                steps.append("rules")
        out = apply_dictionary(db, out)               # the model can undo a spelling; the dictionary has the last word
    out = out[:MAX_TEXT]
    secs = body.get("secs")
    secs = round(float(secs), 1) if isinstance(secs, (int, float)) and 0 < secs < 3600 else 0
    entry = {"id": _id("dict"), "at": round(time.time(), 3), "app": app, "mode": mode, "tone": tone_name,
             "category": category, "words": len(out.split()), "secs": secs}
    if st["keep_words"]:
        entry.update({"text": out, "said": said})
    if not body.get("trial"):                         # the card's "Try it" box is not a dictation
        db["log"].append(entry)
    return {"text": out, "mode": mode, "tone": tone_name, "category": category, "steps": steps, "note": note,
            "id": "" if body.get("trial") else entry["id"]}


def learn(db: dict, body: dict) -> list:
    """The words to add to the dictionary from a corrected dictation (OpenWhispr's correction learner): the original
    is a kept dictation (by id) or the Try-it box's answer, and `text` is how it should have read."""
    original = _text(body.get("original"), MAX_TEXT)
    if body.get("id"):
        e = next((x for x in db["log"] if x["id"] == body["id"]), None)
        if not e or not e.get("text"):
            raise DictationError("That dictation's words weren't kept")
        original = e["text"]
    fixed = _text(body.get("text"), MAX_TEXT)
    if not original.strip() or not fixed.strip():
        raise DictationError("Type how it should have read")
    return correction_learner.extract_corrections(original, fixed, [w["word"] for w in db["words"]])[:20]


# --- insights ----------------------------------------------------------------------------------------------------

def insights(db: dict) -> dict:
    log = db["log"]
    words = sum(e.get("words", 0) for e in log)
    timed = [e for e in log if e.get("secs")]
    spoken = sum(e["secs"] for e in timed)
    timed_words = sum(e.get("words", 0) for e in timed)
    wpm = round(timed_words / spoken * 60) if spoken else 0
    saved = max(0, round(timed_words / TYPING_WPM - spoken / 60, 1)) if spoken else 0
    apps: dict = {}
    days: dict = {}
    for e in log:
        apps[e.get("app") or "Unknown app"] = apps.get(e.get("app") or "Unknown app", 0) + e.get("words", 0)
        d = datetime.fromtimestamp(e["at"], tz=timezone.utc).strftime("%Y-%m-%d")
        days[d] = days.get(d, 0) + e.get("words", 0)
    return {"dictations": len(log), "words": words, "minutes": round(spoken / 60, 1), "wpm": wpm,
            "saved_minutes": saved,
            "apps": sorted(([a, n] for a, n in apps.items()), key=lambda x: -x[1])[:6],
            "days": sorted(days.items())[-14:],
            "modes": {m: sum(1 for e in log if e.get("mode") == m) for m in ("type", "translate", "edit")}}


def state(llm=None) -> dict:
    db = _read()
    t = TONE_TEXT
    kinds = [{"id": c, "title": t["categories"][c]["title"],
              "tones": [{"id": tone, "label": t["tones"][tone], "sample": t["samples"][c][tone]}
                        for tone in tone_style.TONE_OPTIONS[c]]} for c in tone_style.TONE_APP_CATEGORIES]
    return {"settings": db["settings"], "words": db["words"], "styles": db["styles"],
            "log": list(reversed(db["log"][-300:])), "insights": insights(db),
            "tones": [[k, v[0]] for k, v in TONES.items()], "kinds": kinds, "ai": bool(llm)}


# --- the route ---------------------------------------------------------------------------------------------------

def handle(body, llm=None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    try:
        if op == "state":
            return state(llm), 200
        if op == "export":
            return {"text": words_export(_read())}, 200
        if op == "learn":
            return {"words": learn(_read(), body)}, 200
        if op == "polish":
            # The model call runs outside the lock; the log is written after it.
            snap = _read()
            out = polish(snap, body, llm)
            if body.get("trial"):
                return out, 200
            with _lock:
                db = _read()
                db["log"].append(snap["log"][-1])
                _write(db)
            return out, 200
        with _lock:
            db = _read()
            extra: dict = {}
            if op == "settings_save":
                settings_save(db, body.get("settings"))
                if not db["settings"]["keep_words"]:   # turning it off forgets what was kept
                    for e in db["log"]:
                        e.pop("text", None)
                        e.pop("said", None)
            elif op == "word_save":
                extra["word"] = word_save(db, body.get("word"))
            elif op == "word_delete":
                db["words"] = [w for w in db["words"] if w["id"] != body.get("id")]
            elif op == "words_import":
                extra["added"] = words_import(db, body.get("text"))
            elif op == "style_save":
                extra["style"] = style_save(db, body.get("style"))
            elif op == "style_delete":
                db["styles"] = [s for s in db["styles"] if s["id"] != body.get("id")]
            elif op == "log_delete":
                db["log"] = [e for e in db["log"] if e["id"] != body.get("id")]
            elif op == "log_clear":
                db["log"] = []
            elif op == "forget_words":                 # keeps the counts, drops every kept text
                for e in db["log"]:
                    e.pop("text", None)
                    e.pop("said", None)
            else:
                return {"error": "Unknown action"}, 400
            _write(db)
        return {"ok": True, **extra, "state": state(llm)}, 200
    except DictationError as e:
        return {"error": str(e)}, 400
