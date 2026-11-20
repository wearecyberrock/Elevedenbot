"""Assimilis World automations on the server (owner, 2026-11-14): systems keep running without a browser.

An *automation* object on a canvas has a prompt, a trigger (schedule, webhook or manual) and an action. Every minute
(systemd timer: assimilis-world-runner.timer) the runner looks at the server copy of every canvas, runs what is due,
feeds it what is wired into it (notes, records, tables, custom objects, AI answers, other automations, sub-canvas
outputs), and keeps the result in the canvas's inbox, which the World shows. The action "propose" turns the result
into a proposal the owner applies (the weekly self-review uses it). Nothing here sends messages or changes a live
system on its own.
"""
from __future__ import annotations

import base64
import calendar
import html
import json
import re
import time
from datetime import datetime

from api import world_canvas as wc

MAX_INPUT = 12000
WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def is_due(schedule: str, last_ms: int, now: datetime) -> bool:
    s = str(schedule or "").strip().lower()
    if not s:
        return False
    last = datetime.fromtimestamp(last_ms / 1000) if last_ms else None
    m = re.fullmatch(r"every\s+(\d+)\s*(m|min|minutes?|h|hours?)", s)
    if m:
        step = int(m.group(1)) * (60 if m.group(2).startswith("h") else 1)
        return last is None or (now - last).total_seconds() >= max(5, step) * 60 - 20
    if s == "hourly":
        return last is None or (now - last).total_seconds() >= 3580
    m = re.fullmatch(r"monthly\s+(\d{1,2}|last)\s+(\d{1,2}):(\d{2})", s)
    if m:
        last_day = calendar.monthrange(now.year, now.month)[1]
        day = last_day if m.group(1) == "last" else min(max(1, int(m.group(1))), last_day)
        if now.day != day:
            return False
        at = now.replace(hour=int(m.group(2)) % 24, minute=int(m.group(3)) % 60, second=0, microsecond=0)
        return now >= at and (last is None or last < at)
    m = re.fullmatch(r"(daily|weekly\s+(mon|tue|wed|thu|fri|sat|sun))\s+(\d{1,2}):(\d{2})", s)
    if m:
        if m.group(2) and WEEKDAYS[now.weekday()] != m.group(2):
            return False
        at = now.replace(hour=int(m.group(3)) % 24, minute=int(m.group(4)) % 60, second=0, microsecond=0)
        return now >= at and (last is None or last < at)
    return False


def _strip(text: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", " ", str(text or ""))).replace("\xa0", " ").strip()


class Level:
    """One canvas level (the canvas, or the inside of a sub-canvas)."""
    def __init__(self, objects, wires):
        self.objects = {o.get("id"): o for o in objects or [] if isinstance(o, dict)}
        self.wires = [w for w in wires or [] if isinstance(w, dict)]


def _levels(canvas):
    out = {}
    def visit(objects, wires, depth):
        lv = Level(objects, wires)
        for oid, o in lv.objects.items():
            out[oid] = lv
            if o.get("type") == "subcanvas" and isinstance(o.get("inner"), dict) and depth < 6:
                visit(o["inner"].get("objects"), o["inner"].get("wires"), depth + 1)
    visit(canvas.get("objects"), canvas.get("wires"), 0)
    return out


def _port_mode(obj: dict, port_id: str) -> str:
    ports = (obj or {}).get("ports") or {}
    p = ports.get(port_id)
    if isinstance(p, str):
        m = p
    elif isinstance(p, dict):
        m = str(p.get("mode") or "")
    else:
        m = "out" if port_id in ("out", "right", "true", "false", "stat", "err") else "in"
    m = m.lower().strip()
    if m in ("both", "bidirectional", "bidi"):
        return "both"
    return "out" if m == "out" else "in"


def is_wire_bidirectional(w: dict, lv: Level) -> bool:
    if not isinstance(w, dict):
        return False
    if w.get("bidirectional"):
        return True
    src = lv.objects.get(w.get("from"))
    dst = lv.objects.get(w.get("to"))
    if not src or not dst:
        return False
    return (
        _port_mode(src, str(w.get("fromPort") or "out")) == "both"
        or _port_mode(dst, str(w.get("toPort") or "in")) == "both"
    )


def _is_signal_port(obj: dict, port_id: str) -> bool:
    ports = (obj or {}).get("ports") or {}
    p = ports.get(port_id)
    if isinstance(p, dict) and p.get("type") == "signal":
        return True
    return port_id in ("trig", "clk")


def _relay_fallback(o: dict) -> str:
    wi = o.get("_wiredInput")
    if isinstance(wi, dict) and wi.get("text"):
        return str(wi["text"]).strip()
    for k in ("wiredInput", "wiredContext"):
        if isinstance(o.get(k), str) and o[k].strip():
            return o[k].strip()
    return ""


def output_of(o, levels, runs, depth=0, seen=None):
    """What an object passes on, computed on the server (no browser)."""
    if not o or depth > 8:
        return ""
    oid = o.get("id")
    visited = set(seen or ())
    if oid:
        if oid in visited:
            return ""
        visited.add(oid)
    t = o.get("type")
    if t == "note":
        try:
            text = _strip(o["books"][0]["sections"][0]["pages"][0]["content"])
            return text or _relay_fallback(o)
        except (KeyError, IndexError, TypeError):
            return _relay_fallback(o)
    if t == "records":
        rows = []
        try:
            from api import world_records
            if o.get("collection"):
                res, status = world_records.handle({"op": "get", "collection": o.get("collection"), "limit": 200})
                if status == 200:
                    rows = res.get("rows") or []
        except Exception:
            rows = []
        if not rows and isinstance(o.get("rows"), list):
            rows = o["rows"]
        if rows:
            return "\n".join(
                "- " + " | ".join(f"{k}: {v}" for k, v in r.items() if k not in ("id", "_by", "_at") and v not in (None, ""))
                for r in rows if isinstance(r, dict)
            )
        return _relay_fallback(o)
    if t == "table":
        val = "\n".join(", ".join(str(c) for c in r) for r in o.get("rows") or [])
        return val or _relay_fallback(o)
    if t == "math":
        return str(o.get("expr") or "") or _relay_fallback(o)
    if t == "graph":
        val = "; ".join(str(e.get("expr") or "") for e in (o.get("expressions") or []) if isinstance(e, dict) and e.get("expr"))
        return val or _relay_fallback(o)
    if t == "custom":
        outs = o.get("outputs") or {}
        val = str(outs.get("out") or next(iter(outs.values()), "") or "")
        return val or _relay_fallback(o)
    if t == "ai":
        for m in reversed(o.get("messages") or []):
            if m.get("role") == "assistant" and m.get("content"):
                cleaned = re.sub(r"<think>[\s\S]*?</think>", "", str(m["content"]), flags=re.IGNORECASE)
                cleaned = re.sub(r"<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?</(?:canvas_mutate|CANVAS_MUTATE)>", "", cleaned).strip()
                if cleaned:
                    return cleaned
        return _relay_fallback(o)
    if t in ("automation", "report"):
        out = str((runs.get(o.get("id")) or {}).get("output") or (o.get("serverRun") or {}).get("output") or "")
        return out or _relay_fallback(o) or str(o.get("prompt") or o.get("brief") or "")
    if t == "port_out":
        return inputs_of(o, levels, runs, depth + 1, visited) or _relay_fallback(o)
    if t == "subcanvas":
        inner = o.get("inner") or {}
        val = "\n\n".join(filter(None, (output_of(x, levels, runs, depth + 1, visited) for x in inner.get("objects") or [] if x.get("type") == "port_out")))
        return val or _relay_fallback(o)
    if t == "port_in":
        return str(o.get("sample") or "") or _relay_fallback(o)
    if t in ("code", "asci"):
        return str(o.get("output") or o.get("code") or "") or _relay_fallback(o)
    if t == "arci":
        lr = o.get("lastRun") or {}
        return str(lr.get("stdout") or o.get("code") or "") or _relay_fallback(o)
    if t == "ppu":
        return str(o.get("result") or (o.get("registers") or {}).get("r0") or "") or _relay_fallback(o)
    if t == "fanout":
        vs = o.get("variations") or []
        if vs:
            return "\n\n".join(f"[{v.get('label', '')}]: {v.get('prompt', '')}" for v in vs if isinstance(v, dict))
        return str(o.get("masterInput") or "") or _relay_fallback(o)
    if t in ("image", "audio", "video"):
        return str(o.get("imageUrl") or o.get("audioUrl") or o.get("videoUrl") or o.get("prompt") or o.get("motionPrompt") or "") or _relay_fallback(o)
    if t == "doc":
        return str(o.get("markdownOutput") or o.get("outline") or "") or _relay_fallback(o)
    if t == "api":
        rd = o.get("responseData")
        val = json.dumps(rd, ensure_ascii=False) if isinstance(rd, (dict, list)) else str(rd or "")
        return val or str(o.get("reqBody") or o.get("endpoint") or "") or _relay_fallback(o)
    if t == "mcp":
        return str(o.get("result") or o.get("arguments") or "") or _relay_fallback(o)
    if t == "mpu":
        res = o.get("results") or []
        return "\n".join(f"- {e.get('text', '')}" for e in res[:8] if isinstance(e, dict)) or _relay_fallback(o)
    if t == "tpu":
        return str(o.get("output") or "") or _relay_fallback(o)
    if t in ("tasks", "board", "skills", "agents", "logs"):
        rows = o.get("rows") or []
        val = "\n".join(f"- {r.get('title', '')}" for r in rows[:60] if isinstance(r, dict))
        return val or _relay_fallback(o)
    if t == "website":
        parts = [f"Website: {o['url']}" if o.get("url") else "", f"WhatsApp: {o['whatsapp']}" if o.get("whatsapp") else ""]
        return "\n".join(p for p in parts if p) or _relay_fallback(o)
    # Native enterprise & plugin domain objects
    domain = str(o.get("pluginId") or o.get("appId") or o.get("plugin") or o.get("native") or o.get("domain") or t or "").strip().lower()
    if domain in ("erp", "erpnext"):
        try:
            from api import world_erp
            snap, st = world_erp.handle({"op": "state"})
            if st == 200:
                s = snap.get("summary") or {}
                return (
                    f"ERP Summary: receivables={s.get('receivables', 0)}, collected={s.get('collected', 0)}, "
                    f"payables={s.get('payables', 0)}, stock_value={s.get('stock_value', 0)}, "
                    f"low_stock={s.get('low_stock', 0)}, pending_approvals={s.get('pending_approvals', 0)}, "
                    f"gl_balanced={s.get('gl_balanced', True)}"
                )
        except Exception:
            return _relay_fallback(o)
    if domain in ("hrms", "frappe-hrms"):
        try:
            from api import world_hrms
            snap, st = world_hrms.handle({"op": "state"})
            if st == 200:
                s = snap.get("summary") or {}
                return (
                    f"HRMS Summary: active_staff={s.get('active_staff', 0)}, pending_leaves={s.get('pending_leaves', 0)}, "
                    f"pending_expenses={s.get('pending_expenses', 0)}, pending_pay_runs={s.get('pending_pay_runs', 0)}, "
                    f"open_roles={s.get('open_roles', 0)}"
                )
        except Exception:
            return _relay_fallback(o)
    if domain == "chatwoot":
        try:
            from api import world_chatwoot
            rep, st = world_chatwoot.handle({"op": "report", "days": 7})
            if st == 200:
                r = rep.get("report") or {}
                return (
                    f"Chatwoot Helpdesk: conversations={r.get('conversations_count', 0)}, "
                    f"open={r.get('open_count', 0)}, resolved={r.get('resolved_count', 0)}, "
                    f"unassigned={r.get('unassigned_count', 0)}"
                )
        except Exception:
            return _relay_fallback(o)
    if domain == "superset":
        try:
            from api import world_superset
            snap = world_superset.handle({"op": "state"})
            tables = snap.get("tables") or []
            t_summary = ", ".join(f"{tb['name']}({tb['row_count']})" for tb in tables[:12])
            return f"Superset BI ({len(tables)} tables): {t_summary}"
        except Exception:
            return _relay_fallback(o)
    if domain in ("projects", "openproject"):
        try:
            from api import world_projects
            snap, st = world_projects.handle({"op": "state"})
            if st == 200:
                projs = snap.get("projects") or []
                pkgs = snap.get("packages") or []
                return f"Projects ({len(projs)} projects, {len(pkgs)} work packages): " + ", ".join(p.get("name", "") for p in projs[:10])
        except Exception:
            return _relay_fallback(o)
    if domain in ("booking", "calcom"):
        try:
            from api import world_booking
            snap, st = world_booking.handle({"op": "state"})
            if st == 200:
                types = snap.get("types") or []
                bks = snap.get("bookings") or []
                return f"Bookings ({len(types)} event types, {len(bks)} bookings)"
        except Exception:
            return _relay_fallback(o)
    if domain in ("seo", "open-seo", "openseo"):
        try:
            from api import world_seo
            snap, st = world_seo.handle({"op": "history"})
            if st == 200:
                runs_list = snap.get("runs") or snap.get("history") or []
                return f"OpenSEO ({len(runs_list)} audits)"
        except Exception:
            return _relay_fallback(o)
    if domain == "poster":
        try:
            from api import world_poster
            snap, st = world_poster.handle({"op": "state"})
            if st == 200:
                posters = snap.get("posters") or []
                return f"Poster Studio ({len(posters)} posters): " + ", ".join(p.get("title", "") for p in posters[-5:])
        except Exception:
            return _relay_fallback(o)
    if domain in ("messaging", "comms"):
        try:
            from api import world_messaging
            snap, st = world_messaging.handle({"op": "state"})
            if st == 200:
                s = snap.get("summary") or {}
                out = (
                    f"Messaging Summary: total={s.get('total_messages', 0)}, "
                    f"sent={s.get('sent', 0)}, pending_approval={s.get('pending_approval', 0)}"
                )
                return out
        except Exception:
            return _relay_fallback(o)
    return _relay_fallback(o) or str(o.get("title") or "")


def inputs_of(o, levels, runs, depth=0, seen=None):
    oid = o.get("id")
    lv = levels.get(oid)
    if not lv:
        return ""
    visited = set(seen or ())
    if oid:
        visited.add(oid)
    parts = []
    seen_sources = set()
    for w in lv.wires:
        src_id = None
        if w.get("to") == oid and w.get("from") in lv.objects:
            if not _is_signal_port(o, str(w.get("toPort") or "in")):
                src_id = w["from"]
        elif w.get("from") == oid and w.get("to") in lv.objects and is_wire_bidirectional(w, lv):
            if not _is_signal_port(o, str(w.get("fromPort") or "out")):
                src_id = w["to"]
        if not src_id or src_id in seen_sources or src_id in visited:
            continue
        seen_sources.add(src_id)
        src = lv.objects[src_id]
        val = output_of(src, levels, runs, depth + 1, visited)
        if val:
            parts.append(f"[{src.get('title') or src.get('type')}]\n{val}")
    return "\n\n".join(parts)[:MAX_INPUT]


SYSTEM = ("You are an Assimilis automation running on the server for a business. Do the task with the inputs given. "
          "Be concise and practical. Never invent prices, payments or facts that are not in the inputs.")
PROPOSE = ("Reply ONLY with a JSON array of Assimilis World actions that would improve this system (at most three), "
           'for example [{"action":"build","title":"…","objects":[…],"wires":[…]}] or tuning '
           '[{"action":"update","id":"obj-…","updates":{"title":"…"}}]. Reply [] if nothing is worth changing.')


def watch(url: str) -> str:
    """A website check for an automation: status, time, title and the start of the text (public https only)."""
    import socket, ipaddress, urllib.request
    from urllib.parse import urlsplit
    parts = urlsplit(str(url or ""))
    if parts.scheme != "https" or not parts.hostname:
        return "[Website check] Only https addresses can be watched."
    try:
        addrs = {a[4][0] for a in socket.getaddrinfo(parts.hostname, 443)}
        if not addrs or not all(ipaddress.ip_address(a.split("%")[0]).is_global for a in addrs):
            return "[Website check] That address is not a public website."
        t0 = time.time()
        req = urllib.request.Request(url, headers={"User-Agent": "AssimilisSiteWatch/1.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            body = r.read(400_000).decode("utf-8", "replace")
            status = r.status
        title = re.search(r"<title[^>]*>([^<]{0,200})", body, re.I)
        return f"[Website check] {url}: HTTP {status} in {time.time() - t0:.1f}s. Title: {title.group(1).strip() if title else '(none)'}\n" + _strip(body)[:3000]
    except Exception as e:
        return f"[Website check] {url}: NOT REACHABLE ({type(e).__name__})"


def _complete(system, prompt):
    from api.routes import _llm_update_summary
    return _llm_update_summary(system, prompt)


def report_path(root, canvas_id, oid):
    return root / "_reports" / canvas_id / (re.sub(r"[^A-Za-z0-9_-]", "", str(oid))[:80] + ".pdf")


def find_object(canvas, oid):
    for lv in _levels(canvas).values():
        if oid in lv.objects:
            return lv.objects[oid]
    return None


def report_op(body):
    """World ops for a Report object: 'report_preview' builds it without sending; 'report_pdf' gives the last file."""
    from api import world_report
    root, cid, oid = wc._root(), str(body.get("id") or "default"), str(body.get("object") or "")
    if not wc.ID_RE.fullmatch(cid) or not oid:
        return {"error": "Give the canvas id and the report object"}, 400
    if body.get("op") == "report_pdf":
        path = report_path(root, cid, oid)
        if not path.is_file():
            return {"error": "No report yet. Press Preview or Send now."}, 404
        with wc._LOCK:
            run = (wc.inbox(root, cid)["runs"].get(oid) or {})
        return {"file": run.get("file") or "Report.pdf", "pdf": base64.b64encode(path.read_bytes()).decode()}, 200
    _, canvas = wc._load_canvas(root, cid)
    o = find_object(canvas or {}, oid)
    if not o or o.get("type") != "report":
        return {"error": "The report is not saved on the server yet. Wait a moment and try again."}, 404
    levels = _levels(canvas)
    with wc._LOCK:
        runs = wc.inbox(root, cid)["runs"]
    entry = run_report(cid, o, inputs_of(o, levels, runs), _complete, datetime.now(), send=False)
    with wc._LOCK:
        box = wc.inbox(root, cid)
        box["runs"][oid] = entry
        wc.save_inbox(root, cid, box)
    if not entry.get("ok"):
        return {"error": entry.get("error") or "The report could not be made"}, 500
    return report_op({"op": "report_pdf", "id": cid, "object": oid})


def run_report(canvas_id, o, inputs, complete, now, send=True):
    """A Report object: build the PDF, keep it next to the canvas, send it in the background, record who got it."""
    from api import world_report
    root, oid = wc._root(), o.get("id")
    def sent(results):
        # The same dict sits in the runner's `runs`, so whichever save comes last carries the results.
        entry.update(sent=results, sending=False)
        with wc._LOCK:
            box = wc.inbox(root, canvas_id)
            if (box["runs"].get(oid) or {}).get("at", entry["at"]) <= entry["at"]:
                box["runs"][oid] = entry
                wc.save_inbox(root, canvas_id, box)
    try:
        entry = world_report.run(o, inputs, complete, now)
        pdf = base64.b64decode(entry.pop("pdf"))
        path = report_path(root, canvas_id, oid)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(pdf)
        if send and any(world_report.recipients(o).values()):
            entry["sending"] = True
            import threading
            name, caption = entry["file"], entry["caption"]
            threading.Thread(target=lambda: sent(world_report.deliver(pdf, name, o, caption)), daemon=True).start()
        else:
            entry["sending"] = False
    except Exception as e:  # a failing report never stops the others
        entry = {"at": int(now.timestamp() * 1000), "ok": False, "error": str(e)[:300]}
    return entry


def run(cid=None, only=None, now=None, complete=None):
    complete = complete or _complete
    now = now or datetime.now()
    root = wc._root()
    ids = [cid] if cid else [p.stem for p in sorted(root.glob("*.json")) if not p.name.startswith("_")] if root.is_dir() else []
    report = []
    for canvas_id in ids:
        if not wc.ID_RE.fullmatch(canvas_id):
            continue
        meta, canvas = wc._load_canvas(root, canvas_id)
        if not canvas:
            continue
        levels = _levels(canvas)
        with wc._LOCK:
            box = wc.inbox(root, canvas_id)
        runs = box["runs"]
        events = box["events"]
        used = set()
        for oid, lv in levels.items():
            o = lv.objects[oid]
            if o.get("type") == "report":
                due = (only == oid) or (not only and o.get("trigger", "schedule") == "schedule"
                                        and is_due(o.get("schedule"), (runs.get(oid) or {}).get("at", 0), now))
                if due:
                    runs[oid] = run_report(canvas_id, o, inputs_of(o, levels, runs), complete, now)
                    report.append({"canvas": canvas_id, "object": oid, "ok": runs[oid]["ok"]})
                continue
            if o.get("type") != "automation":
                continue
            mine = [e for e in events if e.get("object") == oid]
            due = (only == oid) or (not only and (o.get("trigger") == "schedule" and is_due(o.get("schedule"), (runs.get(oid) or {}).get("at", 0), now)
                                                  or (o.get("trigger") == "webhook" and mine)))
            if not due:
                continue
            ins = inputs_of(o, levels, runs)
            if o.get("watchUrl"):
                ins = (ins + "\n\n" if ins else "") + watch(o["watchUrl"])
            prompt = "Task: " + str(o.get("prompt") or o.get("title") or "")[:4000]
            if ins:
                prompt += "\n\nInputs:\n" + ins
            if mine:
                prompt += "\n\nEvents received:\n" + "\n".join(json.dumps(e.get("payload"), ensure_ascii=False)[:2000] for e in mine[-10:])
            action = o.get("action") or "none"
            system = SYSTEM
            if action == "propose":
                summary, _ = wc._agent_op("summary", {"id": canvas_id}, root)
                prompt += "\n\nThe canvas now:\n" + json.dumps(summary, ensure_ascii=False)[:MAX_INPUT]
                system = SYSTEM + " " + PROPOSE
            entry = {"at": int(now.timestamp() * 1000), "ok": False}
            try:
                out = (complete(system, prompt) or "").strip()
                entry.update(ok=bool(out), output=out[:20000])
                if action == "propose" and out:
                    m = re.search(r"\[[\s\S]*\]", out)
                    muts = json.loads(m.group(0)) if m else []
                    if isinstance(muts, list) and muts:
                        with wc._LOCK:
                            b2 = wc.inbox(root, canvas_id)
                            b2["proposals"].append({"id": "prop-%d" % entry["at"], "title": str(o.get("title") or "Weekly review")[:120],
                                                    "reason": "From the automation's review", "by": "automation", "status": "pending",
                                                    "at": entry["at"], "mutations": muts[:3]})
                            wc.save_inbox(root, canvas_id, b2)
            except Exception as e:  # a failing automation never stops the others
                entry["error"] = str(e)[:300]
            runs[oid] = entry
            used.update(id(e) for e in mine)
            report.append({"canvas": canvas_id, "object": oid, "ok": entry["ok"]})
        if report or used:
            with wc._LOCK:
                box = wc.inbox(root, canvas_id)
                box["runs"].update(runs)
                box["events"] = [e for e in box["events"] if not any(e.get("object") == r["object"] and r["canvas"] == canvas_id for r in report)]
                wc.save_inbox(root, canvas_id, box)
    return {"ran": report}, 200
