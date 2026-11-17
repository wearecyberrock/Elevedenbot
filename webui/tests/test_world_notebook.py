"""Notebooks (Open Notebook · assimilated): Open Notebook's own prompts, chunker and defaults running on this server,
and the card's notebooks, sources, notes, transformations, chat, Ask, search and podcast transcripts. The model is a
stub that records what it was asked."""
import filecmp
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

from api import open_notebook as on
from api import world_notebook as N

WEBUI = Path(__file__).resolve().parent.parent
REPO = WEBUI.parent
COMPONENT = REPO / "components" / "open-notebook"
STATIC = WEBUI / "static"


@pytest.fixture()
def nz(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_NOTEBOOK_DIR", str(tmp_path))
    N._jobs.clear()
    return tmp_path


def call(op, llm=None, **kw):
    out, status = N.handle({"op": op, **kw}, llm=llm)
    assert status == 200, out
    return out


def refused(op, llm=None, **kw):
    out, status = N.handle({"op": op, **kw}, llm=llm)
    assert status == 400, out
    return out["error"]


class Model:
    def __init__(self, replies):
        self.asked, self.replies = [], list(replies)

    def __call__(self, system, user):
        self.asked.append((system, user))
        r = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        return r(system, user) if callable(r) else r


LONG = "\n\n".join(f"## Part {i}\n\n" + ("Tidal power turns the rise and fall of the sea into electricity. " * 30)
                   for i in range(6)) + "\n\nThe Severn estuary has one of the largest tidal ranges in the world."


def test_the_running_files_are_open_notebook_s_own_and_unchanged():
    up = WEBUI / "api" / "open_notebook" / "upstream"
    for rel in ["LICENSE", "open_notebook/config.py", "open_notebook/utils/__init__.py",
                "open_notebook/utils/chunking.py", "open_notebook/utils/token_utils.py",
                "open_notebook/utils/text_utils.py", "open_notebook/utils/url_validation.py",
                "open_notebook/database/migrations/5.surrealql", "open_notebook/database/migrations/7.surrealql"]:
        assert filecmp.cmp(up / rel, COMPONENT / rel, shallow=False), rel
    for p in (COMPONENT / "prompts").rglob("*.jinja"):
        assert filecmp.cmp(p, up / "prompts" / p.relative_to(COMPONENT / "prompts"), shallow=False), p
    assert filecmp.cmp(up / "test_chunking.py", COMPONENT / "tests" / "test_chunking.py", shallow=False)
    vendor = WEBUI / "api" / "open_notebook" / "vendor"
    for lib, lic in [("jinja2", "LICENSE.txt"), ("markupsafe", "LICENSE.txt"), ("langchain_text_splitters", "LICENSE")]:
        assert (vendor / lib / lic).read_text().strip(), lib
    assert "MIT License" in (COMPONENT / "LICENSE").read_text()
    assert "Copyright (c) 2024 Luis Novo" in (up / "LICENSE").read_text()


def test_the_card_s_files_load_with_only_the_standard_library():
    """-S leaves out every installed package, so what loads here is Open Notebook's files and the copies under them."""
    code = ("import sys; sys.path.insert(0, sys.argv[1]); from api import open_notebook as on; "
            "print(len(on.chunk_text('Tides rise and fall. ' * 300)), len(on.default_transformations()), "
            "'cognitive study' in on.render('chat/system', notebook=None, context='x'))")
    done = subprocess.run([sys.executable, "-S", "-c", code, str(Path(__file__).resolve().parents[1])],
                          capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr[-2000:]
    chunks, transformations, rendered = done.stdout.split()
    assert int(chunks) >= 1 and transformations == "6" and rendered == "True"


def test_open_notebook_s_own_chunking_tests_pass_against_the_copy():
    env = dict(os.environ, PYTHONPATH=str(WEBUI))
    r = subprocess.run([sys.executable, "-m", "pytest", "api/open_notebook/upstream/test_chunking.py", "-p",
                        "api.open_notebook", "--noconftest", "-q", "-p", "no:randomly", "-p", "no:cacheprovider"],
                       cwd=WEBUI, env=env, capture_output=True, text=True, timeout=120)
    assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]
    assert "34 passed" in r.stdout


def test_its_defaults_come_from_its_own_migrations():
    trs = on.default_transformations()
    assert [t["name"] for t in trs] == ["Analyze Paper", "Key Insights", "Dense Summary", "Reflections",
                                        "Table of Contents", "Simple Summary"]
    assert [t["name"] for t in trs if t["apply_default"]] == ["Dense Summary"]
    assert on.transformation_instructions().startswith("# INSTRUCTIONS\n\nYou are my learning assistant")
    prof = on.podcast_profiles()
    assert {k: len(v["speakers"]) for k, v in prof.items()} == {"tech_discussion": 2, "solo_expert": 1,
                                                                 "business_analysis": 3}
    assert prof["business_analysis"]["segments"] == 6


def test_its_prompts_render_and_typed_text_is_never_a_template():
    out = on.render("chat/system", notebook={"name": "Tides", "description": "Sea power"}, context="{{ 7 * 7 }}")
    assert "**Name:** Tides" in out and "{{ 7 * 7 }}" in out and "49" not in out
    assert "# CITING SOURCES" in on.render("ask/final_answer", question="q", strategy="s", answers="a")


def test_a_source_is_chunked_by_open_notebook_s_chunker_and_found_by_search(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    assert refused("notebook_add", name="  ") == "Give the notebook's name"
    src = call("source_add", notebook=nb["id"], text=LONG, title="Tidal power")["source"]
    assert src["id"].startswith("source:") and src["chunks"] > 1
    assert src["chunks"] == len(on.chunk_text(LONG))
    hits = call("search", notebook=nb["id"], q="Severn estuary")["results"]
    assert hits and hits[0]["id"] == src["id"]
    assert call("search", notebook=nb["id"], q="volcano")["results"] == []
    view = call("notebook", id=nb["id"])
    assert [s["title"] for s in view["sources"]] == ["Tidal power"] and "text" not in view["sources"][0]
    assert call("source_text", id=src["id"])["text"].endswith("tidal ranges in the world.")
    st = call("state")
    assert st["notebooks"][0]["sources"] == 1 and len(st["transformations"]) == 6


def test_a_transformation_is_its_prompt_after_the_default_instructions_and_becomes_an_insight(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    src = call("source_add", notebook=nb["id"], text=LONG)["source"]
    tr = next(t for t in call("state")["transformations"] if t["name"] == "Key Insights")
    m = Model(["<think>hmm</think>- Tides are predictable."])
    out = call("transform", m, source=src["id"], transformation=tr["id"])
    system, user = m.asked[0]
    assert system.startswith("# INSTRUCTIONS") and tr["prompt"][:80] in system and "# INPUT" in system
    assert user == LONG
    assert out["insight"]["content"] == "- Tides are predictable." and out["insight"]["id"].startswith("insight:")
    assert out["source"]["insights"][0]["title"] == tr["title"]
    assert refused("transform", source=src["id"], transformation=tr["id"]).startswith("This needs the World's model")


def test_the_default_transformation_runs_on_a_new_source_when_asked(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    m = Model(["A dense summary."])
    out = call("source_add", m, notebook=nb["id"], text="Short text about tides.", apply_defaults=True)
    assert out["applied"] == ["Dense Summary"] and len(m.asked) == 1
    assert call("notebook", id=nb["id"])["sources"][0]["insights"][0]["content"] == "A dense summary."
    out = call("source_add", m, notebook=nb["id"], text="Another.")
    assert out["applied"] == [] and len(m.asked) == 1


def test_chat_sees_only_the_context_chosen(nz):
    nb = call("notebook_add", name="Tides", description="Sea power")["notebook"]
    a = call("source_add", notebook=nb["id"], text="Alpha source text.", title="Alpha")["source"]
    b = call("source_add", notebook=nb["id"], text="Beta source text.", title="Beta")["source"]
    note = call("note_add", notebook=nb["id"], content="My own note.")["note"]
    m = Model(["It says alpha [" + a["id"] + "]."])
    out = call("chat", m, notebook=nb["id"], message="What is alpha?",
               context={"sources": {a["id"]: "full content", b["id"]: "not in"}, "notes": {note["id"]: "not in"}})
    system, user = m.asked[0]
    assert "Alpha source text." in system and a["id"] in system and b["id"] not in system and "My own note" not in system
    assert "**Name:** Tides" in system and user == "What is alpha?"
    assert out["context"] == {"sources": 1, "notes": 0}
    call("chat", m, notebook=nb["id"], message="And then?", context={"sources": {}, "notes": {note["id"]: "full content"}})
    system, user = m.asked[1]
    assert "My own note." in system and "Alpha source text." not in system
    assert user.startswith("User: What is alpha?\n\nAssistant: It says alpha") and user.endswith("User: And then?")
    assert len(call("notebook", id=nb["id"])["chat"]) == 4
    call("chat_clear", notebook=nb["id"])
    assert call("notebook", id=nb["id"])["chat"] == []


def test_ask_plans_searches_answers_each_and_joins_them(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    src = call("source_add", notebook=nb["id"], text=LONG, title="Tidal power")["source"]
    plan = json.dumps({"reasoning": "Look for the estuary.", "searches": [
        {"term": "Severn estuary", "instructions": "Say where."}, {"term": "volcano", "instructions": "x"}]})
    m = Model([plan, f"The Severn [{src['id']}].", "Final: the Severn estuary."])
    out = call("ask", m, notebook=nb["id"], question="Where is the big tidal range?")
    assert out["answer"] == "Final: the Severn estuary." and out["reasoning"] == "Look for the estuary."
    assert [s["term"] for s in out["searches"]] == ["Severn estuary", "volcano"]
    assert out["searches"][0]["ids"] == [src["id"]] and out["searches"][1]["ids"] == []
    entry, query, final = m.asked
    assert "Where is the big tidal range?" in entry[0] and '"searches"' in entry[0]
    assert "Severn estuary" in query[0] and src["id"] in query[0] and "tidal ranges in the world" in query[0]
    assert "The Severn [" in final[0]
    assert len(m.asked) == 3


def test_a_podcast_transcript_is_an_outline_then_each_segment(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    call("source_add", notebook=nb["id"], text=LONG, title="Tidal power")
    outline = json.dumps({"segments": [{"name": "Intro", "description": "What tides are", "size": "short"},
                                       {"name": "Severn", "description": "The estuary", "size": "medium"}]})

    def turns(system, user):
        return json.dumps({"transcript": [{"speaker": "Professor Sarah Kim", "dialogue": "Tides rise and fall."},
                                          {"speaker": "Someone else", "dialogue": "Twice a day."}]})
    m = Model([outline, turns])
    job = call("podcast", m, notebook=nb["id"], profile="solo_expert")["job"]
    for _ in range(100):
        job = call("job", id=job["id"])["job"]
        if job["state"] != "running":
            break
        time.sleep(0.05)
    assert job["state"] == "done", job
    ep = call("notebook", id=nb["id"])["podcasts"][0]
    assert [s["name"] for s in ep["outline"]] == ["Intro", "Severn"] and len(ep["transcript"]) == 4
    assert {d["speaker"] for d in ep["transcript"]} == {"Professor Sarah Kim"}
    assert "Professor Sarah Kim" in m.asked[0][0] and len(m.asked) == 3
    assert "Create an educational explanation" in m.asked[0][0]


def test_notes_insights_and_deleting(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    other = call("notebook_add", name="Other")["notebook"]
    src = call("source_add", notebook=nb["id"], text="Some words.")["source"]
    note = call("note_add", notebook=nb["id"], content="First line\nmore", title="")["note"]
    assert note["title"] == "First line" and note["kind"] == "human"
    assert call("note_edit", id=note["id"], content="Changed")["note"]["content"] == "Changed"
    assert refused("note_add", notebook=nb["id"], content=" ") == "Give the note"
    call("note_delete", id=note["id"])
    call("note_add", notebook=other["id"], content="Stays")
    call("notebook_delete", id=nb["id"])
    st = call("state")
    assert [n["name"] for n in st["notebooks"]] == ["Other"] and st["notebooks"][0]["notes"] == 1
    assert refused("source_text", id=src["id"]) == "That source isn't here any more"


def test_a_web_page_must_be_a_public_address(nz):
    nb = call("notebook_add", name="Tides")["notebook"]
    assert "isn't a public address" in refused("source_add", notebook=nb["id"], url="http://127.0.0.1:9/")
    assert "Only http and https" in refused("source_add", notebook=nb["id"], url="file:///etc/passwd")


def test_a_page_s_headings_become_markdown_for_the_chunker():
    p = N._Page()
    p.feed("<html><head><title>T</title><script>x()</script></head><body><h1>Big</h1><p>One.</p><ul><li>a</li></ul>"
           "<nav>menu</nav></body></html>")
    text = "".join(p.parts)
    assert "# Big" in text and "One." in text and "- a" in text and "x()" not in text and "menu" not in text
    assert p.title == "T"


def test_the_card_is_wired():
    js = (STATIC / "assimilis-notes.js").read_text()
    assert "PLUG_NATIVE.notebook = {" in js and "'/api/world/notebook'" in js
    assert "nb(objId, act, a, b, c) { return nbAct(objId, act, a, b, c); }," in js
    spec = next(p for p in json.loads((STATIC / "assimilis-plugins.json").read_text())["plugins"]
                if p["id"] == "open-notebook")
    assert spec["native"] == "notebook" and spec["licence"] == "MIT"
    routes = (WEBUI / "api" / "routes.py").read_text()
    assert 'parsed.path == "/api/world/notebook"' in routes
