"""Assimilis World canvases on the server (owner, 2026-11-14).

Until now a canvas lived only in the browser that drew it (localStorage and IndexedDB), so a system built in the
World could not follow its owner to another device, and the agent elsewhere (WhatsApp, scheduled tasks, Roamies)
could not see it. Each save now also goes here, and a newer server copy is loaded when the World opens.

<STATE_DIR>/world_canvases/<canvas id>.json   {"id", "name", "saved_at", "data": "<the canvas JSON>"}
<STATE_DIR>/world_canvases/_object_types.json  the library of object types made by the AI or by people

Last save wins (by the browser's save time). Ids are checked; a canvas is at most 8 MB.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
import time
from pathlib import Path

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
MAX_CANVAS = 8 * 1024 * 1024
MAX_TYPES = 2 * 1024 * 1024
_LOCK = threading.Lock()


def _root() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_CANVAS_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "world_canvases"


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _read(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _deleted_path(root: Path) -> Path:
    return root / "_deleted.json"


def _read_deleted(root: Path) -> dict[str, int]:
    raw = _read(_deleted_path(root))
    if not isinstance(raw, dict):
        return {}
    out: dict[str, int] = {}
    for cid, ts in raw.items():
        if isinstance(cid, str) and ID_RE.fullmatch(cid) and isinstance(ts, (int, float)) and not isinstance(ts, bool) and ts > 0:
            out[cid] = int(ts)
    return out


def handle(body: dict) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    root = _root()
    if op == "list":
        deleted = _read_deleted(root)
        items = []
        if root.is_dir():
            for p in sorted(root.glob("*.json")):
                if p.name.startswith("_"):
                    continue
                d = _read(p) or {}
                cid = str(d.get("id") or p.stem)
                if cid in deleted:
                    continue
                items.append({"id": cid, "name": str(d.get("name") or "")[:120], "saved_at": d.get("saved_at") or 0,
                              "objects": d.get("objects") or 0})
        return {"canvases": items, "deleted": deleted}, 200
    if op in ("get", "put", "delete"):
        cid = str(body.get("id") or "")
        if not ID_RE.fullmatch(cid):
            return {"error": "Bad canvas id"}, 400
        path = root / f"{cid}.json"
        if op == "get":
            d = _read(path)
            if d:
                return {"id": cid, "saved_at": d.get("saved_at") or 0, "name": d.get("name") or "", "data": d.get("data")}, 200
            deleted = _read_deleted(root)
            if cid in deleted:
                return {"id": cid, "data": None, "deleted": True, "deleted_at": deleted[cid]}, 200
            return {"id": cid, "data": None}, 200
        if op == "delete":
            with _LOCK:
                for p in (path, _inbox_path(root, cid)):
                    try:
                        p.unlink()
                    except FileNotFoundError:
                        pass
                deleted = _read_deleted(root)
                del_at = max(int(time.time() * 1000), deleted.get(cid, 0) + 1)
                deleted[cid] = del_at
                _write(_deleted_path(root), deleted)
            return {"deleted": True, "deleted_at": del_at}, 200
        data = body.get("data")
        if not isinstance(data, str) or len(data.encode("utf-8")) > MAX_CANVAS:
            return {"error": "A canvas is a JSON text of at most 8 MB"}, 400
        try:
            parsed = json.loads(data)
        except ValueError:
            return {"error": "The canvas is not valid JSON"}, 400
        if not isinstance(parsed, dict) or not isinstance(parsed.get("objects"), list):
            return {"error": "Not a canvas"}, 400
        saved_at = body.get("saved_at")
        saved_at = int(saved_at) if isinstance(saved_at, (int, float)) and saved_at > 0 else int(time.time() * 1000)
        with _LOCK:
            deleted = _read_deleted(root)
            del_at = deleted.get(cid, 0)
            if del_at:
                if body.get("recreate") and saved_at > del_at:
                    deleted.pop(cid, None)
                    _write(_deleted_path(root), deleted)
                else:
                    return {"stored": False, "deleted": True, "deleted_at": del_at, "reason": "This canvas was deleted"}, 410
            old = _read(path) or {}
            if (old.get("saved_at") or 0) > saved_at:
                return {"stored": False, "reason": "The server has a newer copy", "saved_at": old.get("saved_at")}, 409
            # The World says which server copy its change was made on; if another device saved after that, it must
            # merge first (it fetches, merges by object and saves again), so no device's change is overwritten.
            base = body.get("base_saved_at")
            if isinstance(base, (int, float)) and not isinstance(base, bool) and old and (old.get("saved_at") or 0) > base:
                return {"stored": False, "reason": "Another device saved this canvas; merge first", "saved_at": old.get("saved_at")}, 409
            _write(path, {"id": cid, "name": str(body.get("name") or parsed.get("worldName") or "")[:120], "saved_at": saved_at,
                          "objects": len(parsed["objects"]), "data": data})
        return {"stored": True, "saved_at": saved_at}, 200
    if op in ("summary", "audit", "propose", "patch", "inbox", "proposal_done"):
        return _agent_op(op, body, root)
    if op == "page_put":
        return page_put(body)
    if op == "page_list":
        d = root / "_pages"
        return {"pages": sorted(p.stem for p in d.glob("*.json")) if d.is_dir() else []}, 200
    if op == "run_due":
        from api import world_runner
        return world_runner.run()
    if op in ("report_preview", "report_pdf"):
        from api import world_runner
        return world_runner.report_op(body)
    if op == "run":
        from api import world_runner
        return world_runner.run(cid=str(body.get("id") or "default"), only=body.get("object"))
    if op == "types_get":
        d = _read(root / "_object_types.json") or {}
        return {"types": d.get("types") or []}, 200
    if op == "types_put":
        types = body.get("types")
        if not isinstance(types, list) or len(json.dumps(types)) > MAX_TYPES:
            return {"error": "Send the object-type library as a list (at most 2 MB)"}, 400
        clean = [t for t in types if isinstance(t, dict) and isinstance(t.get("id"), str) and t["id"].startswith("ot-")][:200]
        with _LOCK:
            _write(root / "_object_types.json", {"types": clean, "saved_at": int(time.time() * 1000)})
        return {"stored": len(clean)}, 200
    return {"error": "Unknown op"}, 400


# ── The agent's canvas tool and the server runner (owner, 2026-11-14) ─────────────────────────────────────────
# From WhatsApp, Gmail or a schedule the agent can read a canvas, tune it and propose new parts; automations run on
# the server without a browser. Nothing here writes the canvas itself (the World may be open and saving): results,
# tunings and proposals go to the canvas's inbox, which the World merges (tunings and run results at once,
# proposals when the owner applies them).
PATCH_KEYS = {"title", "expr", "content", "rolePrompt", "data", "description", "sample", "portName", "schedule", "prompt",
              "endpoint", "headers", "reqBody", "code", "language", "notes", "action", "trigger"}
MAX_PROPOSALS = 20
MAX_EVENTS = 200
HOOK_RE = re.compile(r"^[A-Za-z0-9_-]{20,64}$")


def _load_canvas(root: Path, cid: str):
    d = _read(root / f"{cid}.json")
    if not d or not isinstance(d.get("data"), str):
        return None, None
    try:
        return d, json.loads(d["data"])
    except ValueError:
        return d, None


def _walk(objects, depth=0, path=""):
    for o in objects or []:
        if not isinstance(o, dict):
            continue
        yield o, path, depth
        inner = o.get("inner") if o.get("type") == "subcanvas" else None
        if isinstance(inner, dict) and depth < 6:
            yield from _walk(inner.get("objects"), depth + 1, (path + " > " if path else "") + str(o.get("title") or o.get("id")))


def _inbox_path(root: Path, cid: str) -> Path:
    return root / "_inbox" / f"{cid}.json"


def inbox(root: Path, cid: str) -> dict:
    d = _read(_inbox_path(root, cid)) or {}
    return {"proposals": d.get("proposals") or [], "tunings": d.get("tunings") or [], "runs": d.get("runs") or {},
            "events": d.get("events") or []}


def save_inbox(root: Path, cid: str, box: dict) -> None:
    box["proposals"] = box.get("proposals", [])[-MAX_PROPOSALS:]
    box["tunings"] = box.get("tunings", [])[-200:]
    box["events"] = box.get("events", [])[-MAX_EVENTS:]
    _write(_inbox_path(root, cid), box)


def audit_topology(canvas: dict) -> dict:
    """Validate canvas wire endpoints, port compatibility, and object connectivity."""
    objects = [o for o in (canvas.get("objects") or []) if isinstance(o, dict)]
    wires = [w for w in (canvas.get("wires") or []) if isinstance(w, dict)]
    by_id = {o.get("id"): o for o in objects if o.get("id")}
    connected: set[str] = set()
    invalid_wires: list[dict] = []
    signal_ports = {"trig", "clk"}
    for w in wires:
        src_id, dst_id = w.get("from"), w.get("to")
        if src_id not in by_id or dst_id not in by_id:
            invalid_wires.append({"wire": w, "reason": "Missing source or target object"})
            continue
        if src_id == dst_id:
            invalid_wires.append({"wire": w, "reason": "Self-loop wire"})
            continue
        from_port = str(w.get("fromPort") or "out")
        to_port = str(w.get("toPort") or "in")
        src_p = (by_id[src_id].get("ports") or {}).get(from_port)
        if from_port in signal_ports or (isinstance(src_p, dict) and src_p.get("type") == "signal"):
            invalid_wires.append({"wire": w, "reason": f"Signal input port '{from_port}' cannot be a wire source"})
            continue
        connected.add(src_id)
        connected.add(dst_id)
    isolated = [
        {"id": o.get("id"), "type": o.get("type"), "title": o.get("title")}
        for o in objects
        if not o.get("isConversation") and o.get("id") not in connected
    ]
    return {
        "ok": len(invalid_wires) == 0,
        "object_count": len(objects),
        "wire_count": len(wires),
        "invalid_wires": invalid_wires,
        "isolated": isolated,
    }


def _agent_op(op: str, body: dict, root: Path):
    cid = str(body.get("id") or "default")
    if not ID_RE.fullmatch(cid):
        return {"error": "Bad canvas id"}, 400
    meta, canvas = _load_canvas(root, cid)
    if canvas is None and op != "inbox":
        return {"error": "No server copy of that canvas yet (open it in Assimilis World once)"}, 404
    now = int(time.time() * 1000)
    with _LOCK:
        box = inbox(root, cid)
        if op == "inbox":
            # The World takes tunings (applied there) and keeps proposals and run results.
            out = {"proposals": [p for p in box["proposals"] if p.get("status") == "pending"], "tunings": box["tunings"], "runs": box["runs"]}
            if body.get("take_tunings"):
                box["tunings"] = []
                save_inbox(root, cid, box)
            return out, 200
        if op == "summary":
            objs = [{"id": o.get("id"), "type": o.get("type"), "title": o.get("title"), "inside": p or None,
                     "ports": sorted((o.get("ports") or {}).keys()) if o.get("type") in ("subcanvas", "custom") else None,
                     "last_run": (box["runs"].get(o.get("id")) or {}).get("at")}
                    for o, p, _ in _walk(canvas.get("objects"))]
            return {"id": cid, "name": canvas.get("worldName"), "saved_at": meta.get("saved_at"), "objects": objs[:400],
                    "wires": [{"from": w.get("from"), "to": w.get("to"), "fromPort": w.get("fromPort"), "toPort": w.get("toPort"),
                               "bidirectional": bool(w.get("bidirectional"))}
                              for w in (canvas.get("wires") or [])][:400],
                    "proposals": [{"id": p.get("id"), "title": p.get("title"), "status": p.get("status")} for p in box["proposals"]]}, 200
        if op == "audit":
            return audit_topology(canvas), 200
        if op == "proposal_done":
            for p in box["proposals"]:
                if p.get("id") == body.get("proposal"):
                    p["status"] = "applied" if body.get("applied") else "dismissed"
            save_inbox(root, cid, box)
            return {"ok": True}, 200
        if op == "propose":
            mutations = body.get("mutations")
            if not isinstance(mutations, list) or not mutations or len(json.dumps(mutations)) > 400_000:
                return {"error": "Send mutations: a list of World actions (for example one build)"}, 400
            box["proposals"].append({"id": "prop-%d" % now, "title": str(body.get("title") or "Improvements")[:120],
                                     "reason": str(body.get("reason") or "")[:1000], "by": str(body.get("by") or "agent")[:40],
                                     "status": "pending", "at": now, "mutations": mutations})
        else:  # patch: tune existing objects (no adding or removing)
            changes = body.get("changes")
            if not isinstance(changes, list) or not changes:
                return {"error": "Send changes: [{id, set: {field: value}}]"}, 400
            known = {o.get("id") for o, _, _ in _walk(canvas.get("objects"))}
            clean = []
            for ch in changes[:50]:
                if not isinstance(ch, dict) or ch.get("id") not in known or not isinstance(ch.get("set"), dict):
                    continue
                bad = set(ch["set"]) - PATCH_KEYS
                if bad:
                    return {"error": "Not a tuning change (needs your OK as a proposal): " + ", ".join(sorted(bad))}, 400
                clean.append({"id": ch["id"], "set": ch["set"], "at": now, "by": str(body.get("by") or "agent")[:40]})
            if not clean:
                return {"error": "No matching objects"}, 400
            box["tunings"].extend(clean)
        save_inbox(root, cid, box)
    return {"ok": True}, 200


def queue_hook(token: str, payload) -> tuple[dict, int]:
    """A website or app sends an event to an automation's webhook (public, token-only, rate limited by nginx)."""
    if not HOOK_RE.fullmatch(token or ""):
        return {"error": "not found"}, 404
    root = _root()
    for p in sorted(root.glob("*.json")) if root.is_dir() else []:
        if p.name.startswith("_"):
            continue
        meta, canvas = _load_canvas(root, p.stem)
        if not canvas:
            continue
        for o, _, _ in _walk(canvas.get("objects")):
            if o.get("type") == "automation" and o.get("trigger") == "webhook" and o.get("hookToken") == token:
                with _LOCK:
                    box = inbox(root, p.stem)
                    box["events"].append({"object": o.get("id"), "at": int(time.time() * 1000), "payload": payload})
                    save_inbox(root, p.stem, box)
                return {"received": True}, 202
    return {"error": "not found"}, 404


# ── Landing pages (owner, 2026-11-14): a simple page for a business with its WhatsApp button, hosted at /p/<name>.
#    The server renders it from fields (never HTML from outside), so nothing on it can act as the visitor.
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,39}$")
PAGE_FIELDS = ("name", "tagline", "about", "offer", "hours", "location", "whatsapp", "message", "colour", "email")


def page_put(body: dict) -> tuple[dict, int]:
    slug = str(body.get("slug") or "").lower()
    page = body.get("page") if isinstance(body.get("page"), dict) else {}
    if not SLUG_RE.fullmatch(slug):
        return {"error": "Page name: 2-40 letters, numbers or dashes"}, 400
    clean = {k: str(page.get(k) or "")[:2000] for k in PAGE_FIELDS}
    if not clean["name"]:
        return {"error": "The page needs the business name"}, 400
    if clean["whatsapp"] and not re.fullmatch(r"\+?[0-9 ()-]{7,20}", clean["whatsapp"]):
        return {"error": "WhatsApp number: digits with the country code"}, 400
    if clean["colour"] and not re.fullmatch(r"#[0-9a-fA-F]{6}", clean["colour"]):
        clean["colour"] = ""
    with _LOCK:
        _write(_root() / "_pages" / f"{slug}.json", {"slug": slug, "page": clean, "saved_at": int(time.time() * 1000)})
    return {"ok": True, "url": f"/p/{slug}"}, 200


def page_html(slug: str):
    import html as h
    if not SLUG_RE.fullmatch(str(slug or "")):
        return None
    d = _read(_root() / "_pages" / f"{slug}.json")
    if not d:
        return None
    p = {k: h.escape(v) for k, v in (d.get("page") or {}).items()}
    accent = p.get("colour") or "#3d8c6e"
    digits = re.sub(r"[^0-9]", "", d["page"].get("whatsapp") or "")
    from urllib.parse import quote
    wa = f"https://wa.me/{digits}?text={quote(d['page'].get('message') or 'Hi ' + d['page'].get('name', '') + ', I saw your page')}" if digits else ""
    block = lambda title, key: f"<section><h2>{title}</h2><p>{p[key].replace(chr(10), '<br>')}</p></section>" if p.get(key) else ""
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{p['name']}</title><meta name="description" content="{p.get('tagline', '')}">
<style>:root{{--a:{accent}}}*{{box-sizing:border-box}}body{{margin:0;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1b1f27;background:#f6f7f9}}
header{{background:var(--a);color:#fff;padding:56px 20px 44px;text-align:center}}h1{{margin:0 0 8px;font-size:clamp(30px,6vw,46px)}}header p{{margin:0 auto;max-width:640px;opacity:.95}}
main{{max-width:760px;margin:0 auto;padding:24px 20px 96px}}section{{background:#fff;border-radius:14px;padding:18px 22px;margin:16px 0;box-shadow:0 1px 3px #0001}}h2{{margin:0 0 6px;font-size:20px}}
.wa{{display:inline-flex;align-items:center;gap:10px;background:#25d366;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:999px;margin-top:22px}}
.float{{position:fixed;right:18px;bottom:18px;margin:0;box-shadow:0 8px 24px #0003}}footer{{text-align:center;color:#6b7280;font-size:13px;padding:20px}}</style></head>
<body><header><h1>{p['name']}</h1>{f"<p>{p['tagline']}</p>" if p.get('tagline') else ''}{f'<a class="wa" href="{h.escape(wa)}" rel="noopener">Chat with us on WhatsApp</a>' if wa else ''}</header>
<main>{block('About us', 'about')}{block('What we offer', 'offer')}{block('Opening hours', 'hours')}{block('Where to find us', 'location')}
{f"<section><h2>Email</h2><p>{p['email']}</p></section>" if p.get('email') else ''}</main>
{f'<a class="wa float" href="{h.escape(wa)}" rel="noopener" aria-label="WhatsApp">WhatsApp</a>' if wa else ''}
<footer>{p['name']} · made with Assimilis</footer></body></html>"""
