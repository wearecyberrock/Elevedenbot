"""Open Notebook (lfnovo/open-notebook, MIT, commit 0a50a34e2250): its own files, run as they are.

The whole repository is in `components/open-notebook/`. The files the notebook card runs are copied here unchanged
(`upstream/`), with Open Notebook's licence beside them:

  * its prompts (`upstream/prompts/`): chat, ask (the search strategy, each search's answer and the final answer), the
    transformation wrapper and the podcast outline and transcript, rendered by Jinja2 as Open Notebook renders them;
  * its chunker (`utils/chunking.py`): content-type detection and the Markdown and plain-text splitters, through
    LangChain's own text splitters;
  * its token count (`utils/token_utils.py`), with its own word-count fallback where tiktoken isn't installed;
  * its text helpers (`utils/text_utils.py`): taking a model's thinking out of its answer;
  * its default transformations and podcast profiles (`database/migrations/5.surrealql`, `7.surrealql`), read from
    the migration files themselves.

What they need comes in as source too (`vendor/`, each with its licence): Jinja2 3.1.6 and MarkupSafe 3.0.2 (BSD-3),
langchain-text-splitters (MIT, commit 4a188759dd52) and typing_extensions 4.16.0 (PSF-2.0, for the splitters'
`override`), so they load with nothing but Python's standard library. Where a library is installed already, the
installed one is used. Three small stand-ins are ours (`shims/`): loguru's `logger`, and the four names the splitters take from
langchain_core. Open Notebook's `config.py` makes `./data` folders where it starts, so a stand-in gives its one
setting the splitters need (the tiktoken cache folder) without making any.

Open Notebook's own package `__init__` files import its database and model layers (SurrealDB, LangGraph, esperanto),
which this server doesn't have, so the packages are made here and only the files above are run.
"""
from __future__ import annotations

import importlib
import os
import sys
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
UPSTREAM = HERE / "upstream"
PROMPTS = UPSTREAM / "prompts"
MIGRATIONS = UPSTREAM / "open_notebook" / "database" / "migrations"
COMMIT = "0a50a34e2250"
REPO = "https://github.com/lfnovo/open-notebook"


def _importable(name: str) -> bool:
    try:
        importlib.import_module(name)
        return True
    except ImportError:
        return False


def _add_path(folder: Path) -> None:
    p = str(folder)
    if p not in sys.path:
        sys.path.append(p)      # after everything installed, so an installed library always wins


def _setup() -> None:
    if not (_importable("jinja2") and _importable("langchain_text_splitters")):
        _add_path(HERE / "vendor")
    if not (_importable("loguru") and _importable("langchain_core")):
        _add_path(HERE / "shims")
    if "open_notebook" not in sys.modules:
        pkg = types.ModuleType("open_notebook")
        pkg.__path__ = [str(UPSTREAM / "open_notebook")]
        pkg.__file__ = str(UPSTREAM / "open_notebook" / "__init__.py")
        utils = types.ModuleType("open_notebook.utils")
        utils.__path__ = [str(UPSTREAM / "open_notebook" / "utils")]
        utils.__file__ = str(UPSTREAM / "open_notebook" / "utils" / "__init__.py")
        cfg = types.ModuleType("open_notebook.config")
        try:
            from api.config import STATE_DIR
            cache = Path(STATE_DIR) / "open-notebook" / "tiktoken-cache"
        except Exception:
            cache = Path(os.environ.get("TMPDIR", "/tmp")) / "open-notebook-tiktoken-cache"
        cfg.TIKTOKEN_CACHE_DIR = os.environ.get("TIKTOKEN_CACHE_DIR", "").strip() or str(cache)
        cfg.DEFAULT_LLM_TIMEOUT_SECONDS = 180
        sys.modules.update({"open_notebook": pkg, "open_notebook.utils": utils, "open_notebook.config": cfg})
        pkg.utils, pkg.config = utils, cfg


_setup()

from open_notebook.utils import chunking, text_utils, token_utils  # noqa: E402  (Open Notebook's own files)
import jinja2  # noqa: E402

_TOKEN = None


def _estimate(text: str) -> int:
    """Tokens, roughly, where tiktoken isn't installed (ours).

    Open Notebook's own fallback is words × 1.3. A Chinese or Japanese sentence has no spaces, so it counts as one
    word whatever its length, and its own tests then loop for ever building a long one; and `int()` on each word
    makes the splitter's sum of parts smaller than the whole, so a text just over the limit isn't split. This counts
    each CJK character as one token, each other word as one per four letters, and each mark as one, which adds up
    the same in parts as whole."""
    global _TOKEN
    if _TOKEN is None:
        import re
        _TOKEN = re.compile(r"[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]|[^\W_]+|[^\w\s]", re.U)
    n = 0
    for m in _TOKEN.finditer(str(text or "")):
        w = m.group(0)
        n += 1 if len(w) == 1 else (len(w) + 3) // 4
    return n


if not _importable("tiktoken"):
    token_utils.token_count = _estimate
    chunking.token_count = _estimate

chunk_text = chunking.chunk_text
ContentType = chunking.ContentType
detect_content_type = chunking.detect_content_type
token_count = token_utils.token_count
clean_thinking_content = text_utils.clean_thinking_content
CHUNK_SIZE = chunking.CHUNK_SIZE

# As ai-prompter loads them: one template per file under prompts/, by its path without ".jinja". What people type is
# only ever a value given to a template, never a template itself (Open Notebook's GHSA-f35w-wx37-26q7 rule).
_env = jinja2.Environment(loader=jinja2.FileSystemLoader(str(PROMPTS)), autoescape=False, keep_trailing_newline=True)


def render(name: str, **data) -> str:
    return _env.get_template(f"{name}.jinja").render(**data)


# --- The defaults Open Notebook writes into its database (read from its own migration files) ----------------------

def surreal_json(block: str):
    """One SurrealQL object or list literal, as Open Notebook writes them in its migrations, read as JSON: bare keys
    are quoted and True/False lowered; strings (with their new lines) are kept as they are."""
    import json as _json
    out, k, n = [], 0, len(block)
    while k < n:
        c = block[k]
        if c == '"':
            j = k + 1
            buf = ['"']
            while j < n and block[j] != '"':
                if block[j] == "\\" and j + 1 < n:
                    buf.append(block[j:j + 2])
                    j += 2
                    continue
                buf.append({"\n": "\\n", "\t": "\\t", "\r": "\\r"}.get(block[j], block[j]))
                j += 1
            buf.append('"')
            out.append("".join(buf))
            k = j + 1
            continue
        if c.isalpha() or c == "_":
            j = k
            while j < n and (block[j].isalnum() or block[j] == "_"):
                j += 1
            word = block[k:j]
            m = j
            while m < n and block[m] in " \t\n\r":
                m += 1
            if m < n and block[m] == ":":
                out.append(_json.dumps(word))
            else:
                out.append({"True": "true", "False": "false", "NONE": "null", "None": "null"}.get(word, word))
            k = j
            continue
        out.append(c)
        k += 1
    for i, tok in enumerate(out):           # a comma before "]" or "}" (SurrealQL allows it; JSON doesn't)
        if tok == ",":
            nxt = next((t for t in out[i + 1:] if t.strip()), "")
            if nxt in ("]", "}"):
                out[i] = ""
    return _json.loads("".join(out))


def _literal(text: str, start: int):
    """The bracketed literal that opens at text[start] ("[" or "{"), read as JSON."""
    opener = text[start]
    closer = "]" if opener == "[" else "}"
    depth, k, in_str = 0, start, False
    while k < len(text):
        c = text[k]
        if in_str:
            if c == "\\":
                k += 2
                continue
            if c == '"':
                in_str = False
        elif c == '"':
            in_str = True
        elif c == opener:
            depth += 1
        elif c == closer:
            depth -= 1
            if depth == 0:
                break
        k += 1
    return surreal_json(text[start:k + 1])


def _insert_rows(text: str, table: str) -> list:
    at = text.lower().find(f"insert into {table}")
    return _literal(text, text.find("[", at)) if at >= 0 else []


def podcast_profiles() -> dict:
    """Open Notebook's three sample podcast profiles (migration 7): each episode profile with its speakers."""
    text = (MIGRATIONS / "7.surrealql").read_text(encoding="utf-8")
    speakers = {s["name"]: s for s in _insert_rows(text, "speaker_profile")}
    out = {}
    for p in _insert_rows(text, "episode_profile"):
        sp = speakers.get(p.get("speaker_config"), {})
        out[p["name"]] = {"name": p["name"], "description": p.get("description", ""),
                          "briefing": p.get("default_briefing", ""), "segments": int(p.get("num_segments") or 4),
                          "speakers": [{"name": s.get("name", ""), "backstory": s.get("backstory", ""),
                                        "personality": s.get("personality", "")} for s in sp.get("speakers", [])]}
    return out


def default_transformations() -> list:
    """The six transformations Open Notebook ships (migration 5): name, title, description, prompt, apply_default."""
    rows = _insert_rows((MIGRATIONS / "5.surrealql").read_text(encoding="utf-8"), "transformation")
    return [{"name": r["name"], "title": r.get("title") or r["name"], "description": r.get("description", ""),
             "prompt": r["prompt"], "apply_default": bool(r.get("apply_default"))} for r in rows if r.get("prompt")]


def transformation_instructions() -> str:
    """The instructions Open Notebook puts before every transformation's own prompt (migration 5's default_prompts)."""
    text = (MIGRATIONS / "5.surrealql").read_text(encoding="utf-8")
    at = text.find("UPSERT open_notebook:default_prompts")
    if at < 0:
        return ""
    raw = _literal(text, text.find("{", at)).get("transformation_instructions", "")
    return "\n".join(line.strip() if line.startswith("        ") else line for line in raw.split("\n")).strip()
