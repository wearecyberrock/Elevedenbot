"""The PDF report object (owner, 2026-11-16): a professional PDF from what is wired in, made on the server on a
monthly schedule and sent by email and WhatsApp through the owner bridge spool. The AI fills only a small JSON."""
import base64
import json
import re
import threading
import time
import zlib
from datetime import datetime
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")

ANSWER = json.dumps({"summary": "Revenue rose 12%.", "kpis": [{"label": "Revenue", "value": "J$2,480,000", "note": "+12%"}],
                     "sections": [{"heading": "Money", "points": ["Profit J$870,000 – 35% margin • on target"]}],
                     "actions": ["Chase overdue invoices"]})


def _text(pdf: bytes) -> bytes:
    return b"".join(zlib.decompress(c) for c in re.findall(rb"\nstream\n(.*?)\nendstream", pdf, re.S))


def test_monthly_schedules():
    from api import world_runner as wr
    assert wr.is_due("monthly 1 08:00", 0, datetime(2026, 12, 1, 8, 1))
    assert not wr.is_due("monthly 1 08:00", 0, datetime(2026, 12, 1, 7, 59))
    assert not wr.is_due("monthly 1 08:00", 0, datetime(2026, 12, 2, 8, 1))
    last = int(datetime(2026, 12, 1, 8, 1).timestamp() * 1000)
    assert not wr.is_due("monthly 1 08:00", last, datetime(2026, 12, 1, 9, 0))      # once a month
    assert wr.is_due("monthly last 17:00", 0, datetime(2026, 2, 28, 17, 0))
    assert wr.is_due("monthly 31 09:00", 0, datetime(2026, 11, 30, 9, 0))           # short months: the last day


def test_the_ai_gets_a_small_prompt_and_its_answer_is_cleaned():
    from api import world_report as r
    o = {"title": "Monthly report", "sections": "Highlights\nMoney", "brief": "Sales and costs"}
    prompt = r.prompt_for(o, "x" * 50000, "October 2026")
    assert len(prompt) < r.MAX_INPUT + 1000 and "Highlights" in prompt and "Sales and costs" in prompt
    assert "rect" not in r.SYSTEM and len(r.SYSTEM) < 700                                 # no layout sent to the AI
    doc = r.parse("Sure! " + ANSWER + " hope that helps", o)
    assert [s["heading"] for s in doc["sections"]] == ["Highlights", "Money"]
    assert doc["sections"][0]["points"] == ["No data for this section yet."] and doc["kpis"][0]["value"] == "J$2,480,000"
    assert r.parse("not json at all", o)["summary"] == ""                                   # never an error
    assert r.period_label({}, datetime(2026, 1, 1)) == "December 2025"
    assert r.period_label({"period": "this month"}, datetime(2026, 11, 16)) == "November 2026 (to date)"


def test_pdf_is_valid_and_professional():
    from api import world_report as r
    o = {"title": "Monthly Business Report", "org": "Corrville", "accent": "#0f766e", "sections": "Money"}
    pdf, name, doc, period = r.make(o, "", lambda s, p: ANSWER, datetime(2026, 11, 1, 8))
    assert pdf.startswith(b"%PDF-1.4") and pdf.rstrip().endswith(b"%%EOF") and len(pdf) < 20000
    assert name == "Monthly-Business-Report-October-2026.pdf"
    text = _text(pdf)
    for part in (b"EXECUTIVE SUMMARY", b"J$2,480,000", b"Page 1 of 1", b"Next steps", b"Corrville"):
        assert part in text
    assert b"\x95" in text and b"\x96" in text                                              # bullet and dash, not "?"
    many = json.dumps({"sections": [{"heading": "Money", "points": ["word " * 60] * 5}], "actions": ["word " * 60] * 5})
    long_pdf, *_ = r.make({**o, "sections": "\n".join(["Money"] * 8)}, "", lambda s, p: many, datetime(2026, 11, 1))
    assert b"Page 2 of" in _text(long_pdf)


def test_recipients_are_checked():
    from api import world_report as r
    got = r.recipients({"emails": "me\nsandy@example.com\nnot-an-email", "whatsapp": "me, +1 876 555 0100, 12",
                        "groups": "Corrville\n"})
    assert got == {"emails": ["me", "sandy@example.com"], "whatsapp": ["me", "+18765550100"], "groups": ["Corrville"]}


def test_runner_makes_keeps_and_sends_the_report(tmp_path, monkeypatch):
    from api import world_canvas as wc, world_report as r, world_runner as wr
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path / "canvas"))
    spool = tmp_path / "spool"
    monkeypatch.setattr(r, "SPOOL", spool)
    note = {"id": "n1", "type": "note", "title": "Sales", "books": [{"sections": [{"pages": [{"content": "<p>Revenue 2.48M</p>"}]}]}]}
    rep = {"id": "r1", "type": "report", "title": "Monthly report", "org": "Corrville", "schedule": "monthly 1 08:00",
           "emails": "me\nsandy@example.com", "whatsapp": "me", "groups": "Corrville"}
    wc.handle({"op": "put", "id": "default", "data": json.dumps({"objects": [note, rep], "wires": [{"from": "n1", "to": "r1"}]}), "saved_at": 1})
    stop = threading.Event()
    seen = []
    def bridge():  # the owner agent bridge: answers every request in the spool
        while not stop.is_set():
            for f in spool.glob("*.json") if spool.is_dir() else []:
                req = json.loads(f.read_text())
                seen.append(req)
                f.rename(f.with_suffix(".sent"))
                ok = req["to"] != "group:Corrville"
                f.with_suffix(".result").write_text(json.dumps({"ok": ok} if ok else {"ok": False, "error": "no WhatsApp group"}))
            time.sleep(0.05)
    t = threading.Thread(target=bridge, daemon=True)
    t.start()
    prompts = []
    try:
        res, _ = wr.run(now=datetime(2026, 12, 1, 8, 2), complete=lambda s, p: prompts.append(p) or ANSWER)
        assert res["ran"] == [{"canvas": "default", "object": "r1", "ok": True}] and "Revenue 2.48M" in prompts[0]
        end = time.time() + 10
        while time.time() < end and not (wc.handle({"op": "inbox", "id": "default"})[0]["runs"]["r1"].get("sent")):
            time.sleep(0.1)
    finally:
        stop.set()
    run = wc.handle({"op": "inbox", "id": "default"})[0]["runs"]["r1"]
    assert run["sending"] is False and {x["to"]: x["ok"] for x in run["sent"]} == {
        "me": True, "group:Corrville": False, "sandy@example.com": True} | {"me": True}
    assert "pdf" not in run                                                                  # the file is kept on disk, not polled
    emails = [x for x in seen if x.get("kind") == "email"]
    assert {e["to"] for e in emails} == {"me", "sandy@example.com"} and emails[0]["attachments"][0]["mimetype"] == "application/pdf"
    assert base64.b64decode(emails[0]["attachments"][0]["data"]).startswith(b"%PDF")
    pdf, status = wc.handle({"op": "report_pdf", "id": "default", "object": "r1"})
    assert status == 200 and base64.b64decode(pdf["pdf"]).startswith(b"%PDF")
    assert wr.run(now=datetime(2026, 12, 1, 9, 0), complete=lambda s, p: ANSWER)[0]["ran"] == []   # once a month


def test_world_offers_the_report_object():
    assert "report:      { icon:" in JS and "function buildReportBodyHtml" in JS and "case 'report':      return buildReportBodyHtml" in JS
    assert "spawnObject('report')" in JS and "op: 'report_preview'" in JS and "op: 'report_pdf'" in JS
    assert '"type":"report"' in JS                                                           # the agent can build it
    for cls in (".rep-shell", ".rep-sent", ".rep-to"):
        assert cls in CSS
