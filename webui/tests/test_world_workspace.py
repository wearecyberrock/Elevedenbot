"""The workspace (AppFlowy · assimilated): pages, databases, views, links, comments, Markdown/CSV, templates, AI."""
import csv
import io
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
ROUTES = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))


@pytest.fixture()
def ws(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORKSPACE_DIR", str(tmp_path))
    from api import world_workspace
    return world_workspace


def call(ws, op, llm=None, **body):
    out, code = ws.handle({"op": op, **body}, llm=llm)
    assert code == 200, out
    return out


def refused(ws, op, **body):
    out, code = ws.handle({"op": op, **body})
    assert code == 400, out
    return out["error"]


def new(ws, kind="doc", **kw):
    return call(ws, "page_new", kind=kind, **kw)["id"]


def test_pages_nest_move_and_go_to_the_trash_and_back(ws):
    top = new(ws, title="Home")
    sub = new(ws, title="Plans", parent=top)
    deep = new(ws, title="Q1", parent=sub)
    tree = {p["id"]: p for p in call(ws, "state")["pages"]}
    assert tree[deep]["parent"] == sub and tree[sub]["parent"] == top
    assert "inside itself" in refused(ws, "page_move", id=top, parent=deep)
    other = new(ws, title="Other")
    call(ws, "page_move", id=other, parent="", before=top)
    roots = [p["id"] for p in call(ws, "state")["pages"] if not p["parent"]]
    assert roots == [other, top]
    opened = call(ws, "page", id=deep)
    assert [x["title"] for x in opened["path"]] == ["Home", "Plans"]

    call(ws, "page_trash", id=sub)
    st = call(ws, "state")
    assert {p["id"] for p in st["pages"]} == {top, other}
    assert [t["id"] for t in st["trash"]] == [sub]                # the sub-page goes with it, listed once
    assert "No such page" in refused(ws, "page", id=deep)
    call(ws, "page_restore", id=sub)
    assert {p["id"] for p in call(ws, "state")["pages"]} == {top, other, sub, deep}

    call(ws, "page_trash", id=deep)
    call(ws, "page_trash", id=sub)
    call(ws, "page_restore", id=deep)                             # its parent is still in the trash: back at the top
    assert next(p for p in call(ws, "state")["pages"] if p["id"] == deep)["parent"] == ""
    call(ws, "page_purge", id=sub)
    assert sub not in {t["id"] for t in call(ws, "state")["trash"]}


def test_blocks_are_cleaned_and_history_keeps_versions(ws, monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(ws, "_now", lambda: clock[0])
    pid = new(ws, title="Notes")
    blocks = [{"type": "h1", "text": "Plan"}, {"type": "todo", "text": "Ship", "checked": 1},
              {"type": "image", "url": "javascript:alert(1)"}, {"type": "evil", "text": "<b>x</b>"},
              {"type": "callout", "text": "Note"}, {"type": "code", "lang": "py<script>", "text": "x = 1"}]
    page = call(ws, "page_save", id=pid, blocks=blocks)["open"]["page"]
    got = page["blocks"]
    assert [b["type"] for b in got] == ["h1", "todo", "image", "p", "callout", "code"]
    assert all(re.match(r"^blk-[0-9a-f]{10}$", b["id"]) for b in got)
    assert got[1]["checked"] is True and got[2]["url"] == "" and got[3]["text"] == "<b>x</b>"
    assert got[4]["icon"] == "💡" and got[5]["lang"] == "pyscript"

    clock[0] += 10                                                # close together: no new snapshot
    call(ws, "page_save", id=pid, blocks=got + [{"type": "p", "text": "second"}])
    clock[0] += 600
    after = call(ws, "page_save", id=pid, title="Notes v2", blocks=[{"type": "p", "text": "all new"}])["open"]
    hist = after["history"]
    assert [h["at"] for h in hist] == [1610.0, 1000.0]            # newest first: before this save, and the empty page
    back = call(ws, "history_restore", id=pid, at=1610.0)["open"]
    assert [b["text"] for b in back["page"]["blocks"] if b["type"] == "p"][-1] == "second"
    assert back["page"]["title"] == "Notes" and len(back["history"]) == 3   # what it replaced is kept too
    assert "No such version" in refused(ws, "history_restore", id=pid, at=5.0)


def setup_tasks(ws):
    dbid = new(ws, "database", title="Tasks")
    page = call(ws, "page", id=dbid)["page"]
    status = next(p for p in page["props"] if p["name"] == "Status")
    opts = {o["name"]: o["id"] for o in status["options"]}
    pts = call(ws, "prop_save", db=dbid, prop={"name": "Points", "type": "number"})["prop"]["id"]
    tags = call(ws, "prop_save", db=dbid, prop={"name": "Tags", "type": "multi", "options": ["red", "blue"]})["prop"]
    tag = {o["name"]: o["id"] for o in tags["options"]}
    done = call(ws, "prop_save", db=dbid, prop={"name": "Done", "type": "checkbox"})["prop"]["id"]
    date_ = next(p for p in page["props"] if p["name"] == "Date")["id"]
    rows = {}
    for title, st, p, tg, d, day in (("Write", "Doing", 3, ["red"], False, "2026-11-20"),
                                     ("Test", "To do", 5, ["red", "blue"], False, "2026-11-18"),
                                     ("Plan", "Done", 1, [], True, None), ("Ship", None, None, ["blue"], False, None)):
        vals = {status["id"]: opts.get(st), pts: p, tags["id"]: [tag[t] for t in tg], done: d, date_: day}
        rows[title] = call(ws, "row_new", db=dbid, title=title, values=vals)["id"]
    return dbid, {"status": status["id"], "points": pts, "tags": tags["id"], "done": done, "date": date_}, opts, tag, rows


def test_a_database_filters_sorts_groups_and_counts(ws):
    dbid, P, opts, tag, rows = setup_tasks(ws)
    view = call(ws, "page", id=dbid)["page"]["views"][0]
    v = call(ws, "view_save", db=dbid, view={"id": view["id"], "sorts": [{"prop": P["points"], "dir": "desc"}],
                                             "calcs": {P["points"]: "sum", "title": "count", P["done"]: "pct_checked"}})
    res = v["open"]["result"]
    names = {i: t for t, i in rows.items()}
    assert [names[i] for i in res["rows"]] == ["Test", "Write", "Plan", "Ship"]      # empties last
    assert res["calcs"] == {P["points"]: 9, "title": 4, P["done"]: 25.0}

    f = call(ws, "view_save", db=dbid, view={"id": view["id"], "filters": [{"prop": P["tags"], "op": "has", "value": tag["red"]},
                                                                           {"prop": P["points"], "op": "ge", "value": "4"}]})
    assert [names[i] for i in f["open"]["result"]["rows"]] == ["Test"]
    any_ = call(ws, "view_save", db=dbid, view={"id": view["id"], "match": "any"})
    assert set(names[i] for i in any_["open"]["result"]["rows"]) == {"Write", "Test"}
    dates = call(ws, "view_save", db=dbid, view={"id": view["id"], "match": "all", "sorts": [],
                                                 "filters": [{"prop": P["date"], "op": "before", "value": "2026-11-19"}]})
    assert [names[i] for i in dates["open"]["result"]["rows"]] == ["Test"]

    board = call(ws, "view_save", db=dbid, view={"name": "Board", "layout": "board"})["view"]
    assert board["group"] == P["status"]                          # a board groups by the first select by itself
    groups = call(ws, "page", id=dbid, view=board["id"])["result"]["groups"]
    assert [(g["label"], [names[i] for i in g["rows"]]) for g in groups] == [
        ("No Status", ["Ship"]), ("To do", ["Test"]), ("Doing", ["Write"]), ("Done", ["Plan"])]
    by_tag = call(ws, "view_save", db=dbid, view={"id": board["id"], "group": P["tags"]})["open"]["result"]["groups"]
    assert {g["label"]: sorted(names[i] for i in g["rows"]) for g in by_tag} == {
        "No Tags": ["Plan"], "red": ["Test", "Write"], "blue": ["Ship", "Test"]}
    cal = call(ws, "view_save", db=dbid, view={"name": "Cal", "layout": "calendar"})["view"]
    assert cal["date"] == P["date"]
    call(ws, "view_delete", db=dbid, id=cal["id"])
    call(ws, "view_delete", db=dbid, id=board["id"])
    assert "at least one view" in refused(ws, "view_delete", db=dbid, id=view["id"])

    call(ws, "row_move", id=rows["Ship"], before=rows["Write"])
    plain = call(ws, "view_save", db=dbid, view={"id": view["id"], "filters": [], "sorts": []})["open"]["result"]["rows"]
    assert [names[i] for i in plain] == ["Ship", "Write", "Test", "Plan"]


def test_values_are_checked_and_types_convert(ws):
    dbid, P, opts, tag, rows = setup_tasks(ws)
    link = call(ws, "prop_save", db=dbid, prop={"name": "Link", "type": "url"})["prop"]["id"]
    assert "http" in refused(ws, "row_save", id=rows["Write"], values={link: "javascript:alert(1)"})
    assert "number" in refused(ws, "row_save", id=rows["Write"], values={P["points"]: "lots"})
    assert "date" in refused(ws, "row_save", id=rows["Write"], values={P["date"]: "next week"})
    assert "already" in refused(ws, "prop_save", db=dbid, prop={"name": "points", "type": "text"})
    call(ws, "row_save", id=rows["Write"], values={P["status"]: "opt-0000000000"})    # not an option: cleared
    assert P["status"] not in call(ws, "page", id=rows["Write"])["page"]["values"]

    note = call(ws, "prop_save", db=dbid, prop={"name": "Note", "type": "text"})["prop"]["id"]
    for t, v in (("Write", "Alpha"), ("Test", "Beta"), ("Plan", "alpha")):
        call(ws, "row_save", id=rows[t], values={note: v})
    sel = call(ws, "prop_save", db=dbid, prop={"id": note, "type": "select"})["prop"]
    assert [o["name"] for o in sel["options"]] == ["Alpha", "Beta"]            # matched without case
    vals = {r["title"]: r["values"].get(note) for r in call(ws, "page", id=dbid)["rows"]}
    assert vals["Write"] == vals["Plan"] == sel["options"][0]["id"] and vals["Ship"] is None
    back = call(ws, "prop_save", db=dbid, prop={"id": note, "type": "text"})
    assert {r["title"]: r["values"].get(note) for r in back["open"]["rows"]}["Test"] == "Beta"
    nums = call(ws, "prop_save", db=dbid, prop={"id": P["points"], "type": "text"})
    assert {r["title"]: r["values"].get(P["points"]) for r in nums["open"]["rows"]}["Test"] == "5"

    view = call(ws, "page", id=dbid)["page"]["views"][0]
    call(ws, "view_save", db=dbid, view={"id": view["id"], "hidden": [note], "sorts": [{"prop": note, "dir": "asc"}],
                                         "calcs": {note: "filled"}})
    call(ws, "prop_delete", db=dbid, id=note)
    view = call(ws, "page", id=dbid)["page"]["views"][0]
    assert note not in view["hidden"] + view["order"] + list(view["calcs"]) and not view["sorts"]
    assert all(note not in r["values"] for r in call(ws, "page", id=dbid)["rows"])


def test_relations_mentions_backlinks_and_search(ws):
    dbid, P, opts, tag, rows = setup_tasks(ws)
    people = new(ws, "database", title="People")
    ann = call(ws, "row_new", db=people, title="Ann Example")["id"]
    rel = call(ws, "prop_save", db=dbid, prop={"name": "Owner", "type": "relation", "relation": people})["prop"]["id"]
    call(ws, "row_save", id=rows["Write"], values={rel: [ann, ann, "page-0000000000"]})
    opened = call(ws, "page", id=dbid)
    assert next(r for r in opened["rows"] if r["id"] == rows["Write"])["values"][rel] == [ann]
    assert opened["related"][people]["rows"] == [{"id": ann, "title": "Ann Example"}]
    assert "Ann Example" in call(ws, "export_csv", db=dbid)["csv"]

    doc = new(ws, title="Weekly notes")
    call(ws, "page_save", id=doc, blocks=[{"type": "p", "text": f"Ask @[Write]({rows['Write']}) about the launch"},
                                          {"type": "db", "ref": dbid}])
    back = call(ws, "page", id=rows["Write"])["backlinks"]
    assert back == [{"id": doc, "title": "Weekly notes", "kind": "doc"}]
    got = call(ws, "page", id=doc)
    assert got["titles"][rows["Write"]]["title"] == "Write"
    assert got["inline"][dbid]["total"] == 4 and len(got["inline"][dbid]["rows"]) == 4

    hits = call(ws, "search", q="LAUNCH")["hits"]
    assert hits[0]["page"] == doc and hits[0]["where"] == "text"
    h = hits[0]
    assert [h["text"][a:b] for a, b in h["marks"]] == ["launch"]
    assert "@Write" in h["text"] and "page-" not in h["text"]
    assert any(x["page"] == rows["Write"] and x["where"] == "Owner" for x in call(ws, "search", q="ann ex")["hits"])
    assert call(ws, "search", q="a")["hits"] == []


def test_comments_and_reactions(ws):
    pid = new(ws, title="Doc")
    blk = call(ws, "page_save", id=pid, blocks=[{"type": "p", "text": "x"}])["open"]["page"]["blocks"][0]["id"]
    c = call(ws, "comment_add", page=pid, block=blk, text="Looks good", by="Ann")["open"]["comments"][0]
    assert c["block"] == blk and c["by"] == "Ann"
    assert "Write" in refused(ws, "comment_add", page=pid, text="   ")
    r = call(ws, "react", id=c["id"], emoji="👍", by="Ben")["open"]["comments"][0]
    assert r["reactions"] == {"👍": ["Ben"]}
    assert call(ws, "react", id=c["id"], emoji="👍", by="Ben")["open"]["comments"][0]["reactions"] == {}
    assert "reactions" in refused(ws, "react", id=c["id"], emoji="<img>")
    assert call(ws, "comment_delete", id=c["id"])["open"]["comments"] == []


def test_markdown_and_csv_go_out_and_come_back(ws):
    md = """# Launch plan

Intro line one
line two

## Steps
1. First
2. Second
- [x] Done thing
- [ ] Open thing
- bullet
> a quote
> more

```python
print("hi")
```

$$
e = mc^2
$$

---
![Logo](https://example.com/logo.png)
"""
    pid = call(ws, "import_md", markdown=md)["id"]
    page = call(ws, "page", id=pid)["page"]
    assert page["title"] == "Launch plan"
    # The file's own "# Title" beats its file name; with no heading the file name is used.
    assert call(ws, "page", id=call(ws, "import_md", markdown=md, title="launch-v2")["id"])["page"]["title"] == "Launch plan"
    assert call(ws, "page", id=call(ws, "import_md", markdown="Just a line", title="notes-file")["id"])["page"]["title"] == "notes-file"
    assert [b["type"] for b in page["blocks"]] == ["p", "h1", "number", "number", "todo", "todo", "bullet", "quote",
                                                   "code", "math", "divider", "image"]
    assert page["blocks"][0]["text"] == "Intro line one\nline two" and page["blocks"][4]["checked"] is True
    assert page["blocks"][8]["lang"] == "python" and page["blocks"][11]["url"] == "https://example.com/logo.png"
    out = call(ws, "export_md", id=pid)["markdown"]
    again = call(ws, "page", id=call(ws, "import_md", markdown=out)["id"])["page"]
    assert [(b["type"], b.get("text")) for b in again["blocks"]] == [(b["type"], b.get("text")) for b in page["blocks"]]

    text = "Name,Amount,When,Paid,Kind,Site\n=cmd|' /C calc'!A0,10,2026-11-01,yes,Food,https://example.com\nRent,1200.5,2026-11-02,no,Home,\nTea,3,,yes,Food,https://example.org\n"
    dbid = call(ws, "import_csv", csv=text, title="Spending")["id"]
    page = call(ws, "page", id=dbid)
    types = {p["name"]: p["type"] for p in page["page"]["props"]}
    assert types == {"Amount": "number", "When": "date", "Paid": "checkbox", "Kind": "select", "Site": "url"}
    assert len(page["rows"]) == 3
    exported = list(csv.reader(io.StringIO(call(ws, "export_csv", db=dbid)["csv"])))
    assert exported[0] == ["Name", "Amount", "When", "Paid", "Kind", "Site"]
    assert exported[1][0].startswith("'=") and exported[2][1] == "1200.5" and exported[2][3] == "No"
    assert "#" in call(ws, "export_md", id=dbid)["markdown"] and "| Rent |" in call(ws, "export_md", id=dbid)["markdown"]


def test_templates_make_fresh_copies(ws):
    tpls = {t["name"]: t["id"] for t in call(ws, "state")["templates"]}
    assert {"Meeting notes", "To-do list", "Project tracker", "Reading list"} <= set(tpls)
    a = call(ws, "page_new", template=tpls["Project tracker"])["id"]
    b = call(ws, "page_new", template=tpls["Project tracker"], title="Second")["id"]
    pa, pb = call(ws, "page", id=a), call(ws, "page", id=b)
    assert [v["layout"] for v in pa["page"]["views"]] == ["board", "grid", "calendar"]
    assert len(pa["rows"]) == 3 and pb["page"]["title"] == "Second"
    assert not {p["id"] for p in pa["page"]["props"]} & {p["id"] for p in pb["page"]["props"]}
    groups = pa["result"]["groups"]
    assert [len(g["rows"]) for g in groups] == [0, 1, 1, 1]

    other = new(ws, title="Elsewhere")
    doc = new(ws, title="Weekly")
    sub = new(ws, title="Sub", parent=doc)
    call(ws, "page_save", id=doc, blocks=[{"type": "p", "text": f"See @[Elsewhere]({other})"}, {"type": "page", "ref": sub}])
    t = call(ws, "template_save", id=doc, name="My weekly")["template"]
    copy_ = call(ws, "page", id=call(ws, "page_new", template=t["id"])["id"])
    assert other in copy_["page"]["blocks"][0]["text"]                       # a link outside the template stays
    assert copy_["page"]["blocks"][1]["ref"] not in (sub, "") and copy_["children"][0]["title"] == "Sub"
    assert copy_["page"]["blocks"][1]["ref"] == copy_["children"][0]["id"]
    call(ws, "template_delete", id=t["id"])
    assert "No such template" in refused(ws, "page_new", template=t["id"])


def test_the_model_writes_in_a_page_and_fills_a_column(ws):
    pid = new(ws, title="Pitch")
    blocks = call(ws, "page_save", id=pid, blocks=[{"type": "p", "text": "we sell good tea"}, {"type": "p", "text": "end"}])["open"]["page"]["blocks"]
    seen = []

    def llm(system, user):
        seen.append((system, user))
        if "Translate" in system:
            return "nous vendons du bon thé"
        return ">>> We sell excellent tea." if "Rewrite" in system else "More about the tea."

    out = call(ws, "ai", llm=llm, id=pid, block=blocks[0]["id"], action="improve")["open"]
    assert out["page"]["blocks"][0]["text"] == "We sell excellent tea." and len(out["history"]) >= 1
    assert ">>> we sell good tea" in seen[0][1]
    out = call(ws, "ai", llm=llm, id=pid, block=blocks[0]["id"], action="continue")["open"]
    assert [b["text"] for b in out["page"]["blocks"]] == ["We sell excellent tea.", "More about the tea.", "end"]
    out = call(ws, "ai", llm=llm, id=pid, block=blocks[0]["id"], action="translate", language="French")["open"]
    assert out["page"]["blocks"][0]["text"] == "nous vendons du bon thé" and "French" in seen[-1][0]
    assert "model" in refused(ws, "ai", id=pid, block=blocks[0]["id"], action="improve")
    out, code = ws.handle({"op": "ai", "id": pid, "action": "dance"}, llm=llm)
    assert code == 400

    dbid, P, opts, tag, rows = setup_tasks(ws)
    note = call(ws, "prop_save", db=dbid, prop={"name": "Note", "type": "text"})["prop"]["id"]
    call(ws, "row_save", id=rows["Plan"], values={note: "keep me"})
    filled = call(ws, "ai_fill", llm=lambda s, u: "note for " + u.splitlines()[0][6:], db=dbid, prop=note,
                  instruction="Write a note.")
    assert filled["filled"] == 3
    vals = {r["title"]: r["values"].get(note) for r in filled["open"]["rows"]}
    assert vals == {"Write": "note for Write", "Test": "note for Test", "Plan": "keep me", "Ship": "note for Ship"}
    fill = call(ws, "ai_fill", llm=lambda s, u: "Doing; Unknown", db=dbid, prop=P["status"], instruction="Guess.")
    assert fill["filled"] == 1                                    # only Ship had no status; no new option made
    status = next(p for p in fill["open"]["page"]["props"] if p["id"] == P["status"])
    assert [o["name"] for o in status["options"]] == ["To do", "Doing", "Done"]
    assert call(ws, "state", llm=llm)["ai"] is True and call(ws, "state")["ai"] is False


def test_the_world_wires_it_in():
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "appflowy")
    assert spec["native"] == "workspace"
    assert "PLUG_NATIVE.workspace = {" in JS and "'/api/world/workspace'" in JS
    assert '"/api/world/workspace"' in ROUTES and "world_workspace.handle(body, llm=_llm_update_summary)" in ROUTES
    block = CSS[CSS.index("/* The workspace"):CSS.index("/* end of the workspace */")]
    assert "#" not in block and "animation" not in block and "transition" not in block
