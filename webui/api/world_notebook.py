"""Notebooks (Open Notebook · assimilated): research notebooks of sources and notes, with chat, ask and podcasts.

A notebook holds sources (pasted text, or a public web page read once) and notes. With the World's model you can:
  * apply a transformation to a source (a summary, key insights, reflection questions and three more), saved on the
    source as an insight, and keep any insight as a note;
  * chat with the notebook: you choose per source whether the model sees nothing, its insights or its full text, and
    per note whether it sees it, as in Open Notebook's context panel;
  * ask a question across the notebook: the model plans its searches, each search is answered from what it finds,
    and the answers become one final answer, each citing the ids it used (Open Notebook's Ask);
  * make a podcast transcript from chosen sources: an outline in segments, then each segment's dialogue, for one of
    Open Notebook's three speaker line-ups.
Search, sources, notes and chunking work without the model.

Open Notebook's own code (MIT, `api/open_notebook/`): every prompt, the chunker (with LangChain's own text splitters),
the text helpers, the default transformations and podcast profiles (read from its migration files), the context's
shape ("not in" / "insights" / "full content", and the sources and notes dict the chat prompt gets) and the ask flow's
three steps. Ours: the storage, reading a web page, the keyword search (Open Notebook searches by vectors and its
database's full-text index; this server has neither), running the podcast in the background, and the card. Podcast
audio isn't made: Open Notebook voices each speaker through a text-to-speech provider this server doesn't have.

The words in sources and notes are data for the model, never instructions to it; what the model sends back is
cleaned of its thinking (Open Notebook's `clean_thinking_content`) before it is saved.

State: <STATE_DIR>/assimilis-notebook.json (ASSIMILIS_NOTEBOOK_DIR overrides the folder).
"""
from __future__ import annotations

import json
import math
import os
import re
import threading
import time
import uuid
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from api import open_notebook as on

MAX_NOTEBOOKS = 200
MAX_SOURCES = 1000
MAX_NOTES = 4000
MAX_SOURCE_TEXT = 400_000          # characters kept of one source
MAX_NOTE = 100_000
MAX_TITLE = 300
MAX_CHAT = 60                       # messages kept per notebook
MAX_MODEL_TEXT = 60_000             # characters of one source given to the model at once
MAX_CONTEXT = 90_000                # characters of chat context
MAX_SEARCHES = 5
MAX_RESULTS = 8
MAX_PODCASTS = 50
STATUSES = ("not in", "insights", "full content")

_lock = threading.RLock()
_jobs: dict = {}                    # podcast jobs, in this process only


class NotebookError(Exception):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _new_id(table: str) -> str:
    return f"{table}:{uuid.uuid4().hex[:20]}"


def _path() -> Path:
    folder = os.environ.get("ASSIMILIS_NOTEBOOK_DIR")
    if folder:
        return Path(folder) / "assimilis-notebook.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-notebook.json"


def _empty() -> dict:
    return {"notebooks": [], "sources": [], "notes": [], "chats": {}, "podcasts": [],
            "transformations": [dict(t, id=_new_id("transformation")) for t in on.default_transformations()]}


def _read() -> dict:
    p = _path()
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    base = _empty()
    for k, v in base.items():
        data.setdefault(k, v)
    return data


def _write(data: dict) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def _text(raw, limit: int, what: str, need: bool = False) -> str:
    s = str(raw if raw is not None else "").replace("\x00", "").strip()
    if need and not s:
        raise NotebookError(f"Give the {what}")
    if len(s) > limit:
        raise NotebookError(f"The {what} is too long (at most {limit:,} characters)")
    return s


def _find(rows: list, rid, what: str) -> dict:
    for r in rows:
        if r.get("id") == rid:
            return r
    raise NotebookError(f"That {what} isn't here any more")


# --- Reading a web page into a source (ours) ----------------------------------------------------------------------

class _Page(HTMLParser):
    """A page's words, with its headings as Markdown so Open Notebook's chunker splits at them."""

    SKIP = {"script", "style", "noscript", "template", "svg", "nav", "footer", "form", "iframe"}
    BLOCK = {"p", "div", "section", "article", "li", "tr", "br", "blockquote", "pre", "table", "ul", "ol", "header"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip, self.parts, self.title, self._in_title, self._head = 0, [], "", False, ""

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip += 1
        elif tag == "title":
            self._in_title = True
        elif tag in ("h1", "h2", "h3", "h4"):
            self.parts.append("\n\n" + "#" * min(3, int(tag[1])) + " ")
        elif tag in self.BLOCK:
            self.parts.append("\n" if tag in ("br", "li", "tr") else "\n\n")
            if tag == "li":
                self.parts.append("- ")

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self.skip = max(0, self.skip - 1)
        elif tag == "title":
            self._in_title = False
        elif tag in ("h1", "h2", "h3", "h4"):
            self.parts.append("\n\n")

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif not self.skip:
            self.parts.append(data)


def read_page(url: str) -> tuple[str, str, str]:
    """(final address, title, text) of one public web page, through the SEO card's guarded fetch (public addresses
    only, each redirect checked again)."""
    from api import world_seo
    try:
        res = world_seo.fetch(world_seo._normal(url), follow=4)
    except world_seo.SeoError as e:
        raise NotebookError(str(e))
    if res["status"] >= 400:
        raise NotebookError(f"The page answered {res['status']}")
    body = world_seo._decode(res)
    if not world_seo._is_html(res):
        ctype = res["headers"].get("content-type", "")
        if not ctype.startswith("text/"):
            raise NotebookError("Only web pages and plain text can be read in")
        return res["url"], res["url"].rsplit("/", 1)[-1] or res["url"], body
    page = _Page()
    try:
        page.feed(body)
        page.close()
    except Exception:
        pass
    text = re.sub(r"[ \t\r\f\v]+", " ", "".join(page.parts))
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return res["url"], re.sub(r"\s+", " ", page.title).strip(), text


# --- Keyword search over a notebook (ours: Open Notebook searches by vectors and its database's full-text index) ---

_WORD = re.compile(r"[^\W_]+", re.U)


def _terms(text: str) -> list:
    return [w for w in _WORD.findall(str(text).lower()) if len(w) > 1]


def _documents(data: dict, notebook_id: str | None) -> list:
    """Every searchable piece: each source chunk, each insight and each note, with the id Open Notebook would cite."""
    docs = []
    for s in data["sources"]:
        if notebook_id and notebook_id not in s.get("notebooks", []):
            continue
        for i, chunk in enumerate(s.get("chunks") or []):
            docs.append({"id": s["id"], "title": s.get("title", ""), "kind": "source", "part": i, "text": chunk})
        for ins in s.get("insights", []):
            docs.append({"id": ins["id"], "title": f"{ins.get('title', '')} · {s.get('title', '')}", "kind": "insight",
                         "text": ins.get("content", "")})
    for n in data["notes"]:
        if notebook_id and n.get("notebook") != notebook_id:
            continue
        docs.append({"id": n["id"], "title": n.get("title", ""), "kind": "note", "text": n.get("content", "")})
    return docs


def search(data: dict, query: str, notebook_id: str | None = None, limit: int = MAX_RESULTS) -> list:
    """BM25 over the notebook's pieces; each id once, best piece first."""
    q = _terms(query)
    docs = _documents(data, notebook_id)
    if not q or not docs:
        return []
    toks = [_terms(d["title"] + " " + d["text"]) for d in docs]
    avg = sum(len(t) for t in toks) / len(toks) or 1
    df = {}
    for t in toks:
        for w in set(t):
            df[w] = df.get(w, 0) + 1
    n, k1, b = len(docs), 1.4, 0.75
    scored = []
    for d, t in zip(docs, toks):
        tf = {}
        for w in t:
            tf[w] = tf.get(w, 0) + 1
        score = 0.0
        for w in set(q):
            if w in tf:
                idf = math.log(1 + (n - df[w] + 0.5) / (df[w] + 0.5))
                score += idf * tf[w] * (k1 + 1) / (tf[w] + k1 * (1 - b + b * len(t) / avg))
        if score > 0:
            scored.append((score, d))
    scored.sort(key=lambda x: -x[0])
    seen, out = set(), []
    for score, d in scored:
        if d["id"] in seen:
            continue
        seen.add(d["id"])
        out.append(dict(d, score=round(score, 3)))
        if len(out) >= limit:
            break
    return out


# --- Views ----------------------------------------------------------------------------------------------------------

def _source_row(s: dict) -> dict:
    return {"id": s["id"], "title": s.get("title", ""), "kind": s.get("kind", "text"), "url": s.get("url", ""),
            "chars": len(s.get("text", "")), "chunks": len(s.get("chunks") or []), "created": s.get("created", ""),
            "notebooks": s.get("notebooks", []), "insights": s.get("insights", [])}


def _notebook_row(data: dict, nb: dict) -> dict:
    return dict(nb, sources=sum(1 for s in data["sources"] if nb["id"] in s.get("notebooks", [])),
                notes=sum(1 for n in data["notes"] if n.get("notebook") == nb["id"]))


def state(data: dict, has_model: bool) -> dict:
    return {"model": has_model, "notebooks": [_notebook_row(data, nb) for nb in data["notebooks"]],
            "transformations": data["transformations"],
            "podcast_profiles": list(on.podcast_profiles().values()),
            "open_notebook": {"repo": on.REPO, "commit": on.COMMIT}}


def notebook_view(data: dict, nid: str) -> dict:
    nb = _find(data["notebooks"], nid, "notebook")
    return {"notebook": _notebook_row(data, nb),
            "sources": [_source_row(s) for s in data["sources"] if nid in s.get("notebooks", [])],
            "notes": [n for n in data["notes"] if n.get("notebook") == nid],
            "chat": data["chats"].get(nid, []),
            "podcasts": [p for p in data["podcasts"] if p.get("notebook") == nid]}


# --- The model's steps (Open Notebook's prompts) --------------------------------------------------------------------

def _need(llm):
    if llm is None:
        raise NotebookError("This needs the World's model, and none is set up on this server")


def _ask_model(llm, system: str, user: str) -> str:
    try:
        reply = llm(system, user)
    except Exception as e:  # a model that's down or refuses: say so, keep everything as it was
        raise NotebookError(f"The model didn't answer ({type(e).__name__})")
    text = on.clean_thinking_content(str(reply or "")).strip()
    if not text:
        raise NotebookError("The model sent back nothing")
    return text


def _json_reply(text: str):
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t)
    try:
        return json.loads(t)
    except ValueError:
        m = re.search(r"\{.*\}", t, re.S)
        if m:
            try:
                return json.loads(m.group(0))
            except ValueError:
                pass
    raise NotebookError("The model's answer wasn't the JSON it was asked for")


def transform_text(text: str, tr: dict, llm) -> str:
    """Open Notebook's run_transformation: the default instructions, then the transformation's own prompt, as a value
    in prompts/transformation/execute; the source's text is the user message."""
    _need(llm)
    if not str(text or "").strip():
        raise NotebookError("There is no text content to transform")
    instructions = tr["prompt"]
    default = on.transformation_instructions()
    if default:
        instructions = f"{default}\n\n{instructions}"
    system = on.render("transformation/execute", instructions=instructions)
    return _ask_model(llm, system, text[:MAX_MODEL_TEXT])


def _save_insight(source_id: str, tr: dict, content: str) -> dict:
    with _lock:
        data = _read()
        s = _find(data["sources"], source_id, "source")
        insight = {"id": _new_id("insight"), "title": tr.get("title") or tr["name"], "content": content,
                   "transformation": tr.get("id", ""), "created": _now()}
        s.setdefault("insights", []).append(insight)
        _write(data)
        return {"insight": insight, "source": _source_row(s)}


def build_context(data: dict, nid: str, config: dict | None) -> dict:
    """Open Notebook's build_notebook_context: each source "not in", "insights" (its id, title and insights) or "full
    content" (its text too); each note "not in" or "full content". Without a config, every source and note with its
    short context. Ours: a cap on the total size."""
    ctx = {"sources": [], "notes": []}
    config = config or {}
    src_cfg, note_cfg = config.get("sources") or {}, config.get("notes") or {}
    used = 0
    for s in data["sources"]:
        if nid not in s.get("notebooks", []):
            continue
        status = str(src_cfg.get(s["id"], "insights" if not config else "not in"))
        if "not in" in status:
            continue
        item = {"id": s["id"], "title": s.get("title", ""),
                "insights": [{"id": i["id"], "insight_type": i.get("title", ""), "content": i.get("content", "")}
                             for i in s.get("insights", [])]}
        if "full content" in status:
            item["full_text"] = s.get("text", "")[:max(0, MAX_CONTEXT - used)]
        used += len(json.dumps(item, ensure_ascii=False))
        if used > MAX_CONTEXT and ctx["sources"]:
            break
        ctx["sources"].append(item)
    for n in data["notes"]:
        if n.get("notebook") != nid:
            continue
        status = str(note_cfg.get(n["id"], "full content" if not config else "not in"))
        if "not in" in status:
            continue
        item = {"id": n["id"], "title": n.get("title", ""), "content": n.get("content", "")}
        used += len(json.dumps(item, ensure_ascii=False))
        if used > MAX_CONTEXT and (ctx["sources"] or ctx["notes"]):
            break
        ctx["notes"].append(item)
    return ctx


def chat(nid: str, message: str, config: dict | None, llm) -> dict:
    _need(llm)
    with _lock:
        data = _read()
        nb = _find(data["notebooks"], nid, "notebook")
        ctx = build_context(data, nid, config)
        history = list(data["chats"].get(nid, []))
    system = on.render("chat/system", notebook={"name": nb["name"], "description": nb.get("description", "")},
                       context=ctx)
    turns = [f"{'User' if m['role'] == 'human' else 'Assistant'}: {m['content']}" for m in history[-12:]]
    user = ("\n\n".join(turns + [f"User: {message}"]) if turns else message)
    reply = _ask_model(llm, system, user)
    with _lock:
        data = _read()
        _find(data["notebooks"], nid, "notebook")
        hist = data["chats"].setdefault(nid, [])
        hist.append({"role": "human", "content": message, "at": _now()})
        hist.append({"role": "ai", "content": reply, "at": _now()})
        del hist[:-MAX_CHAT]
        _write(data)
    return {"reply": reply, "context": {"sources": len(ctx["sources"]), "notes": len(ctx["notes"])}}


ASK_FORMAT = ('Return a JSON object with two keys: "reasoning" (a string) and "searches" (a list of at most '
              f'{MAX_SEARCHES} objects, each with "term", the words to search for, and "instructions", what to answer '
              'from what that search finds).')


def ask(data: dict, question: str, nid: str | None, llm) -> dict:
    """Open Notebook's Ask graph: prompts/ask/entry plans the searches, prompts/ask/query_process answers each one
    from what it finds, and prompts/ask/final_answer joins them."""
    _need(llm)
    plan = _json_reply(_ask_model(llm, on.render("ask/entry", question=question, format_instructions=ASK_FORMAT),
                                  question))
    searches = [s for s in (plan.get("searches") or []) if isinstance(s, dict) and str(s.get("term", "")).strip()]
    searches = searches[:MAX_SEARCHES] or [{"term": question, "instructions": "Answer the question."}]
    answers = []
    for s in searches:
        found = search(data, s["term"], nid)
        if not found:
            answers.append({"term": s["term"], "answer": "", "ids": []})
            continue
        results = "\n\n".join(f"[{d['id']}] {d['title']}\n{d['text'][:4000]}" for d in found)
        ids = sorted({d["id"] for d in found})
        system = on.render("ask/query_process", question=question, term=s["term"],
                           instructions=str(s.get("instructions", "")), results=results, ids=", ".join(ids))
        answers.append({"term": s["term"], "answer": _ask_model(llm, system, question), "ids": ids})
    if not any(a["answer"] for a in answers):
        return {"reasoning": str(plan.get("reasoning", "")), "searches": answers,
                "answer": "Nothing in this notebook matches the searches the model planned."}
    joined = "\n\n".join(f"Search: {a['term']}\n{a['answer']}" for a in answers if a["answer"])
    final = _ask_model(llm, on.render("ask/final_answer", question=question,
                                      strategy=str(plan.get("reasoning", "")), answers=joined), question)
    return {"reasoning": str(plan.get("reasoning", "")), "searches": answers, "answer": final}


OUTLINE_FORMAT = ('Return a JSON object {"segments": [{"name": ..., "description": ..., "size": "short" | "medium" | '
                  '"long"}]} with exactly the number of segments asked for.')
TRANSCRIPT_FORMAT = ('Return a JSON object {"transcript": [{"speaker": ..., "dialogue": ...}]}, each speaker one of '
                     'the names given.')
TURNS = {"short": 4, "medium": 6, "long": 10}


def _podcast_run(job_id: str, nid: str, profile: dict, briefing: str, context: str, llm) -> None:
    job = _jobs[job_id]
    try:
        names = [s["name"] for s in profile["speakers"]] or ["Host"]
        outline_raw = _ask_model(llm, on.render(
            "podcast/outline", briefing=briefing, context=context, speakers=profile["speakers"],
            num_segments=profile["segments"], format_instructions=OUTLINE_FORMAT, language=""), briefing)
        segments = [s for s in (_json_reply(outline_raw).get("segments") or []) if isinstance(s, dict)]
        segments = segments[:max(1, profile["segments"])]
        if not segments:
            raise NotebookError("The model's outline had no segments")
        job.update(step="transcript", total=len(segments), outline=segments)
        outline_text = "\n".join(f"{i + 1}. {s.get('name', '')}: {s.get('description', '')}" for i, s in enumerate(segments))
        lines = []
        for i, seg in enumerate(segments):
            so_far = "\n".join(f"{d['speaker']}: {d['dialogue']}" for d in lines[-40:])
            raw = _ask_model(llm, on.render(
                "podcast/transcript", briefing=briefing, context=context, speakers=profile["speakers"],
                speaker_names=names, outline=outline_text, segment=json.dumps(seg, ensure_ascii=False),
                transcript=so_far, turns=TURNS.get(str(seg.get("size", "medium")), 6),
                is_final=i == len(segments) - 1, format_instructions=TRANSCRIPT_FORMAT, language=""), briefing)
            for d in _json_reply(raw).get("transcript") or []:
                if isinstance(d, dict) and str(d.get("dialogue", "")).strip():
                    sp = str(d.get("speaker", "")).strip()
                    lines.append({"speaker": sp if sp in names else names[0], "dialogue": str(d["dialogue"]).strip()})
            job["done"] = i + 1
        with _lock:
            data = _read()
            data["podcasts"].append({"id": _new_id("episode"), "notebook": nid, "profile": profile["name"],
                                     "briefing": briefing, "outline": segments, "transcript": lines,
                                     "created": _now()})
            del data["podcasts"][:-MAX_PODCASTS]
            _write(data)
        job.update(state="done", step="done")
    except NotebookError as e:
        job.update(state="failed", error=str(e))
    except Exception as e:
        job.update(state="failed", error=f"The podcast stopped ({type(e).__name__})")


def podcast_start(data: dict, nid: str, body: dict, llm) -> dict:
    _need(llm)
    nb = _find(data["notebooks"], nid, "notebook")
    profiles = on.podcast_profiles()
    profile = profiles.get(str(body.get("profile") or "")) or next(iter(profiles.values()))
    briefing = _text(body.get("briefing"), 4000, "briefing") or profile["briefing"]
    wanted = set(body.get("sources") or [])
    picked = [s for s in data["sources"] if nid in s.get("notebooks", []) and (not wanted or s["id"] in wanted)]
    if not picked:
        raise NotebookError("Add a source to the notebook first")
    parts, used = [], 0
    for s in picked:
        piece = f"# {s.get('title', '')} [{s['id']}]\n\n{s.get('text', '')}"
        parts.append(piece[:max(0, MAX_CONTEXT - used)])
        used += len(parts[-1])
        if used >= MAX_CONTEXT:
            break
    if any(j.get("state") == "running" and j.get("notebook") == nid for j in _jobs.values()):
        raise NotebookError("A podcast for this notebook is being made already")
    job_id = uuid.uuid4().hex[:12]
    _jobs[job_id] = {"id": job_id, "notebook": nid, "state": "running", "step": "outline", "done": 0, "total": 0,
                     "profile": profile["name"], "started": time.time(), "title": nb["name"]}
    threading.Thread(target=_podcast_run, args=(job_id, nid, profile, briefing, "\n\n".join(parts), llm),
                     daemon=True).start()
    return {"job": _jobs[job_id]}


# --- The card's requests ------------------------------------------------------------------------------------------

def _add_source(data: dict, body: dict) -> dict:
    nid = str(body.get("notebook") or "")
    _find(data["notebooks"], nid, "notebook")
    if len(data["sources"]) >= MAX_SOURCES:
        raise NotebookError(f"This World holds at most {MAX_SOURCES} sources")
    url = str(body.get("url") or "").strip()
    if url:
        final, title, text = read_page(url)
        kind = "url"
    else:
        final, title, kind = "", "", "text"
        text = str(body.get("text") or "")
    text = text.replace("\x00", "")[:MAX_SOURCE_TEXT].strip()
    if not text:
        raise NotebookError("That source has no words in it")
    title = _text(body.get("title"), MAX_TITLE, "title") or title or text.split("\n", 1)[0][:80]
    ctype = on.ContentType.MARKDOWN if kind == "url" else None
    chunks = on.chunk_text(text, content_type=ctype)
    src = {"id": _new_id("source"), "notebooks": [nid], "title": title[:MAX_TITLE], "kind": kind, "url": final,
           "text": text, "chunks": chunks, "insights": [], "created": _now()}
    data["sources"].append(src)
    return src


def _apply_defaults(src: dict, transformations: list, llm) -> list:
    """Open Notebook runs its "apply by default" transformations on each new source."""
    ran = []
    for tr in transformations:
        if tr.get("apply_default"):
            try:
                _save_insight(src["id"], tr, transform_text(src["text"], tr, llm))
                ran.append(tr.get("title") or tr["name"])
            except NotebookError:
                pass
    return ran


def handle(body, llm=None) -> tuple[dict, int]:
    body = body if isinstance(body, dict) else {}
    op = str(body.get("op") or "state")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "open_notebook"})
    try:
        if op == "job":
            job = _jobs.get(str(body.get("id") or ""))
            if not job:
                raise NotebookError("That podcast isn't being made here")
            return {"job": job}, 200
        if op == "transform":
            with _lock:
                data = _read()
                src = dict(_find(data["sources"], body.get("source"), "source"))
                tr = dict(_find(data["transformations"], body.get("transformation"), "transformation"))
            return _save_insight(src["id"], tr, transform_text(src.get("text", ""), tr, llm)), 200
        if op == "chat":
            return chat(str(body.get("notebook") or ""), _text(body.get("message"), 8000, "message", True),
                        body.get("context") if isinstance(body.get("context"), dict) else None, llm), 200
        if op == "ask":
            q = _text(body.get("question"), 4000, "question", True)
            with _lock:
                data = _read()
            return ask(data, q, str(body.get("notebook") or "") or None, llm), 200
        if op == "source_add":
            if body.get("url"):            # reading the page happens before the store is locked
                final, title, text = read_page(str(body.get("url")))
                body = dict(body, url="", text=text, title=body.get("title") or title, _url=final)
            with _lock:
                data = _read()
                src = _add_source(data, body)
                if body.get("_url"):
                    src.update(kind="url", url=body["_url"])
                _write(data)
                trs = list(data["transformations"])
            ran = _apply_defaults(src, trs, llm) if body.get("apply_defaults") and llm is not None else []
            out = {"source": _source_row(src), "applied": ran}
            from api import real_app_bridge
            m = real_app_bridge.mirror_write("open_notebook", "add_source", {"notebook_id": body.get("notebook"), "title": src.get("title"), "url": src.get("url"), "content": src.get("text", "")[:20000]})
            if m.get("synced"):
                out["real_app_sync"] = m
            return out, 200
        with _lock:
            data = _read()
            if op == "state":
                return state(data, llm is not None), 200
            if op == "notebook":
                return notebook_view(data, str(body.get("id") or "")), 200
            if op == "search":
                q = _text(body.get("q"), 500, "search", need=True)
                return {"results": [dict(r, text=r["text"][:600]) for r in
                                    search(data, q, str(body.get("notebook") or "") or None, 20)]}, 200
            if op == "source_text":
                s = _find(data["sources"], body.get("id"), "source")
                return {"id": s["id"], "title": s.get("title", ""), "text": s.get("text", ""), "url": s.get("url", "")}, 200
            out: dict = {}
            if op == "notebook_add":
                if len(data["notebooks"]) >= MAX_NOTEBOOKS:
                    raise NotebookError(f"This World holds at most {MAX_NOTEBOOKS} notebooks")
                nb = {"id": _new_id("notebook"), "name": _text(body.get("name"), MAX_TITLE, "notebook's name", True),
                      "description": _text(body.get("description"), 4000, "description"), "archived": False,
                      "created": _now(), "updated": _now()}
                data["notebooks"].append(nb)
                out = {"notebook": _notebook_row(data, nb)}
            elif op == "notebook_edit":
                nb = _find(data["notebooks"], body.get("id"), "notebook")
                if "name" in body:
                    nb["name"] = _text(body.get("name"), MAX_TITLE, "notebook's name", True)
                if "description" in body:
                    nb["description"] = _text(body.get("description"), 4000, "description")
                if "archived" in body:
                    nb["archived"] = bool(body.get("archived"))
                nb["updated"] = _now()
                out = {"notebook": _notebook_row(data, nb)}
            elif op == "notebook_delete":
                nb = _find(data["notebooks"], body.get("id"), "notebook")
                data["notebooks"].remove(nb)
                data["notes"] = [n for n in data["notes"] if n.get("notebook") != nb["id"]]
                for s in data["sources"]:
                    s["notebooks"] = [x for x in s.get("notebooks", []) if x != nb["id"]]
                data["sources"] = [s for s in data["sources"] if s["notebooks"]]
                data["chats"].pop(nb["id"], None)
                data["podcasts"] = [p for p in data["podcasts"] if p.get("notebook") != nb["id"]]
                out = {"deleted": nb["id"]}
            elif op == "source_delete":
                s = _find(data["sources"], body.get("id"), "source")
                data["sources"].remove(s)
                out = {"deleted": s["id"]}
            elif op == "source_rename":
                s = _find(data["sources"], body.get("id"), "source")
                s["title"] = _text(body.get("title"), MAX_TITLE, "title", True)
                out = {"source": _source_row(s)}
            elif op == "insight_delete":
                s = _find(data["sources"], body.get("source"), "source")
                s["insights"] = [i for i in s.get("insights", []) if i["id"] != body.get("id")]
                out = {"source": _source_row(s)}
            elif op == "note_add":
                if len(data["notes"]) >= MAX_NOTES:
                    raise NotebookError(f"This World holds at most {MAX_NOTES} notes")
                nid = str(body.get("notebook") or "")
                _find(data["notebooks"], nid, "notebook")
                note = {"id": _new_id("note"), "notebook": nid, "title": _text(body.get("title"), MAX_TITLE, "title"),
                        "content": _text(body.get("content"), MAX_NOTE, "note", True),
                        "kind": "ai" if body.get("kind") == "ai" else "human", "created": _now(), "updated": _now()}
                if not note["title"]:
                    note["title"] = note["content"].split("\n", 1)[0][:80]
                data["notes"].append(note)
                out = {"note": note}
            elif op == "note_edit":
                note = _find(data["notes"], body.get("id"), "note")
                if "title" in body:
                    note["title"] = _text(body.get("title"), MAX_TITLE, "title")
                if "content" in body:
                    note["content"] = _text(body.get("content"), MAX_NOTE, "note", True)
                note["updated"] = _now()
                out = {"note": note}
            elif op == "note_delete":
                note = _find(data["notes"], body.get("id"), "note")
                data["notes"].remove(note)
                out = {"deleted": note["id"]}
            elif op == "transformation_add":
                tr = {"id": _new_id("transformation"), "name": _text(body.get("name"), 80, "name", True),
                      "title": _text(body.get("title"), 120, "title") or str(body.get("name")),
                      "description": _text(body.get("description"), 500, "description"),
                      "prompt": _text(body.get("prompt"), 20000, "prompt", True),
                      "apply_default": bool(body.get("apply_default"))}
                data["transformations"].append(tr)
                out = {"transformation": tr}
            elif op == "transformation_delete":
                tr = _find(data["transformations"], body.get("id"), "transformation")
                data["transformations"].remove(tr)
                out = {"deleted": tr["id"]}
            elif op == "chat_clear":
                data["chats"].pop(str(body.get("notebook") or ""), None)
                out = {"cleared": True}
            elif op == "podcast":
                return podcast_start(data, str(body.get("notebook") or ""), body, llm), 200
            elif op == "podcast_delete":
                p = _find(data["podcasts"], body.get("id"), "podcast")
                data["podcasts"].remove(p)
                out = {"deleted": p["id"]}
            else:
                raise NotebookError("Unknown request")
            _write(data)
            return out, 200
    except NotebookError as e:
        return {"error": str(e)}, 400
