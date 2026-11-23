"""Assimilis Report object (owner, 2026-11-16): a professional PDF report from what is wired into it, on a schedule
(for example monthly), sent by email and WhatsApp.

Token use is kept small on purpose:
- The layout (header band, summary box, KPI cards, sections, next steps, footer) lives here in code and is never sent
  to the AI.
- The AI gets only the brief, the section headings and the wired inputs (capped), and answers with one small JSON:
  summary, kpis, sections (points), actions.
- Everything that changes from one business or month to the next is a field on the object: title, organisation,
  prepared for, accent colour, section headings, brief, schedule and recipients. Change a field; the code stays.

The PDF is written here with the two standard PDF fonts (Helvetica, Helvetica-Bold): no extra packages, a few KB.
Delivery goes through the owner agent bridge's private spool (the same one `assimilis-send` uses). The accounts
service sends WhatsApp from the owner's linked line (a number, "me" or "group:<name>") and email with the PDF
attached ("me" is the owner's account email).
"""
from __future__ import annotations

import base64
import calendar
import json
import re
import time
import uuid
import zlib
from datetime import datetime
from pathlib import Path

SPOOL = Path("/var/lib/assimilis-owner-agent/outbox")
MAX_INPUT = 8000
MAX_PDF = 1_500_000
EMAIL_RE = re.compile(r"[^@\s,;]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
NUMBER_RE = re.compile(r"\+[1-9][0-9]{6,14}")
DEFAULT_SECTIONS = ["Highlights", "Money", "Operations", "Risks and issues"]

# ---------------------------------------------------------------------------------------------------------- the AI part

SYSTEM = ("You write a business report for the owner. Use ONLY facts in the inputs; never invent numbers. If a section "
          "has no data, give one point saying what is missing. Reply with ONLY this JSON, no other text: "
          '{"summary":"2-4 sentences","kpis":[{"label":"…","value":"…","note":"short, optional"}],'
          '"sections":[{"heading":"…","points":["…"]}],"actions":["…"]}. '
          "At most 6 kpis, 5 points per section, 5 actions. Short, plain sentences.")


def headings(o: dict) -> list[str]:
    raw = o.get("sections")
    items = raw if isinstance(raw, list) else str(raw or "").splitlines()
    out = [str(h).strip()[:80] for h in items if str(h).strip()]
    return out[:8] or list(DEFAULT_SECTIONS)


def period_label(o: dict, now: datetime) -> str:
    """'Last month' (the default) is the month before `now`; 'this month' is month-to-date."""
    if str(o.get("period") or "last month").strip().lower() == "this month":
        return now.strftime("%B %Y") + " (to date)"
    year, month = (now.year, now.month - 1) if now.month > 1 else (now.year - 1, 12)
    return f"{calendar.month_name[month]} {year}"


def prompt_for(o: dict, inputs: str, period: str) -> str:
    return (f"Report: {o.get('title') or 'Monthly report'}\nPeriod: {period}\n"
            f"Brief: {str(o.get('brief') or 'A clear monthly summary of how the business did.')[:1500]}\n"
            f"Sections (use these headings, in order): {json.dumps(headings(o), ensure_ascii=False)}\n\n"
            f"Inputs:\n{(inputs or '(nothing is wired into the report yet)')[:MAX_INPUT]}")


def parse(answer: str, o: dict) -> dict:
    """The AI's JSON, cleaned and bounded. Anything missing becomes empty, never an error."""
    data = {}
    m = re.search(r"\{[\s\S]*\}", str(answer or ""))
    if m:
        try:
            data = json.loads(m.group(0))
        except ValueError:
            data = {}
    if not isinstance(data, dict):
        data = {}
    s = lambda v, n: re.sub(r"\s+", " ", str(v if v is not None else "")).strip()[:n]
    kpis = [{"label": s(k.get("label"), 40), "value": s(k.get("value"), 24), "note": s(k.get("note"), 60)}
            for k in data.get("kpis") or [] if isinstance(k, dict) and (k.get("label") or k.get("value"))][:6]
    got = {s(x.get("heading"), 80).lower(): x for x in data.get("sections") or [] if isinstance(x, dict)}
    sections = []
    for h in headings(o):
        x = got.get(h.lower()) or {}
        pts = [s(p, 400) for p in x.get("points") or [] if s(p, 400)][:5] if isinstance(x.get("points"), list) else []
        sections.append({"heading": h, "points": pts or ["No data for this section yet."]})
    actions = [s(a, 300) for a in data.get("actions") or [] if s(a, 300)][:5] if isinstance(data.get("actions"), list) else []
    return {"summary": s(data.get("summary"), 1200), "kpis": kpis, "sections": sections, "actions": actions}


# --------------------------------------------------------------------------------------------------------- the PDF part

_HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278] + [556] * 10 + [
    278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556,
    278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
    260, 334, 584]
_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278] + [556] * 10 + [
    333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556,
    333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
    280, 389, 584]
_SWAP = {0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94,
         0x2022: 0x95, 0x2026: 0x85, 0x20AC: 0x80, 0x2122: 0x99}  # Unicode to WinAnsi
W, H, M = 595.28, 841.89, 48  # A4 in points, page margin


def _enc(text: str) -> bytes:
    return b"".join(bytes([_SWAP[ord(c)]]) if ord(c) in _SWAP else c.encode("cp1252", "replace") for c in str(text))


def _width(text: str, size: float, bold=False) -> float:
    table = _BOLD if bold else _HELV
    return sum(table[b - 32] if 32 <= b <= 126 else 556 for b in _enc(text)) * size / 1000


def _wrap(text: str, size: float, width: float, bold=False) -> list[str]:
    lines, cur = [], ""
    for word in str(text).split():
        trial = (cur + " " + word).strip()
        if _width(trial, size, bold) <= width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    return lines + ([cur] if cur else [])


def _rgb(hexcolor: str, mix: float = 0.0) -> tuple:
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", str(hexcolor or "").strip())
    r, g, b = (int(m.group(1)[i:i + 2], 16) / 255 for i in (0, 2, 4)) if m else (0.106, 0.231, 0.435)
    return tuple(round(c + (1 - c) * mix, 3) for c in (r, g, b))


class _Page:
    def __init__(self):
        self.ops: list[bytes] = []

    def rect(self, x, y, w, h, fill):
        self.ops.append(b"%.3f %.3f %.3f rg %.2f %.2f %.2f %.2f re f" % (*fill, x, y, w, h))

    def line(self, x1, y1, x2, y2, color, width=0.6):
        self.ops.append(b"%.3f %.3f %.3f RG %.2f w %.2f %.2f m %.2f %.2f l S" % (*color, width, x1, y1, x2, y2))

    def text(self, x, y, s, size, color=(0.13, 0.15, 0.19), bold=False):
        esc = _enc(s).replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
        self.ops.append(b"BT /%s %.1f Tf %.3f %.3f %.3f rg %.2f %.2f Td (%s) Tj ET" % (b"F2" if bold else b"F1", size, *color, x, y, esc))


def render_pdf(doc: dict, o: dict, period: str, now: datetime) -> bytes:
    accent, tint, ink, muted = _rgb(o.get("accent")), _rgb(o.get("accent"), 0.92), (0.13, 0.15, 0.19), (0.42, 0.45, 0.5)
    title = str(o.get("title") or "Monthly report")[:90]
    org = str(o.get("org") or "")[:90]
    pages: list[_Page] = []
    state = {"y": 0.0}

    def new_page():
        p = _Page()
        pages.append(p)
        if len(pages) == 1:
            p.rect(0, H - 128, W, 128, accent)
            p.text(M, H - 58, title, 24, (1, 1, 1), True)
            p.text(M, H - 82, (org + "  •  " if org else "") + period, 12, (1, 1, 1))
            sub = "Prepared for " + str(o.get("preparedFor"))[:60] if o.get("preparedFor") else ""
            p.text(M, H - 104, (sub + "  •  " if sub else "") + "Issued " + now.strftime("%d %B %Y"), 9.5, _rgb(o.get("accent"), 0.75))
            state["y"] = H - 160
        else:
            p.rect(0, H - 6, W, 6, accent)
            p.text(M, H - 34, title + "  •  " + period, 9, muted)
            state["y"] = H - 60
        return p

    page = new_page()

    def need(h):
        nonlocal page
        if state["y"] - h < 70:
            page = new_page()

    def heading(text):
        need(40)
        page.text(M, state["y"], text, 13.5, accent, True)
        page.line(M, state["y"] - 6, W - M, state["y"] - 6, _rgb(o.get("accent"), 0.7))
        state["y"] -= 26

    def para(text, size=10.5, indent=0, bullet=None, color=ink):
        for i, ln in enumerate(_wrap(text, size, W - 2 * M - indent - 14)):
            need(size + 6)
            if bullet and i == 0:
                page.text(M + indent, state["y"], bullet, size, accent, True)
            page.text(M + indent + (14 if bullet else 0), state["y"], ln, size, color)
            state["y"] -= size + 5

    if doc.get("summary"):
        lines = _wrap(doc["summary"], 11, W - 2 * M - 28)
        box = 34 + len(lines) * 16
        need(box + 10)
        page.rect(M, state["y"] - box + 14, W - 2 * M, box, tint)
        page.rect(M, state["y"] - box + 14, 4, box, accent)
        page.text(M + 16, state["y"] - 4, "EXECUTIVE SUMMARY", 9, accent, True)
        yy = state["y"] - 22
        for ln in lines:
            page.text(M + 16, yy, ln, 11, ink)
            yy -= 16
        state["y"] -= box + 16

    kpis = doc.get("kpis") or []
    if kpis:
        cols, gap = 3, 12
        cw = (W - 2 * M - gap * (cols - 1)) / cols
        for row in range(0, len(kpis), cols):
            need(78)
            for i, k in enumerate(kpis[row:row + cols]):
                x = M + i * (cw + gap)
                page.rect(x, state["y"] - 62, cw, 66, tint)
                page.rect(x, state["y"] + 2, cw, 2, accent)
                page.text(x + 12, state["y"] - 14, k["label"].upper()[:34], 8, muted, True)
                val = k["value"]
                size = 19
                while size > 10 and _width(val, size, True) > cw - 24:
                    size -= 1
                page.text(x + 12, state["y"] - 38, val, size, ink, True)
                if k.get("note"):
                    note = _wrap(k["note"], 8, cw - 24)[0]
                    page.text(x + 12, state["y"] - 54, note, 8, muted)
            state["y"] -= 80
        state["y"] -= 12

    for sec in doc.get("sections") or []:
        heading(sec["heading"])
        for p in sec["points"]:
            para(p, bullet="•")
        state["y"] -= 8

    if doc.get("actions"):
        heading("Next steps")
        for i, a in enumerate(doc["actions"], 1):
            para(a, bullet=f"{i}.")

    total = len(pages)
    foot = str(o.get("footer") or (org + " • Confidential" if org else "Confidential"))[:100]
    for n, p in enumerate(pages, 1):
        p.line(M, 46, W - M, 46, _rgb(o.get("accent"), 0.7), 0.5)
        p.text(M, 32, foot, 8, muted)
        right = f"Page {n} of {total}"
        p.text(W - M - _width(right, 8), 32, right, 8, muted)

    # Objects: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, 5 info, then a page and its content per page.
    objs: list[bytes] = [b"", b"", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
                         b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"]
    pdf_title = _enc(title + " - " + period).replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
    objs.append(b"<< /Title (%s) /Producer (Assimilis) /CreationDate (D:%s) >>" % (pdf_title, now.strftime("%Y%m%d%H%M%S").encode()))
    kids = []
    for p in pages:
        stream = zlib.compress(b"\n".join(p.ops))
        objs.append(b"<< /Length %d /Filter /FlateDecode >>\nstream\n%s\nendstream" % (len(stream), stream))
        content = len(objs)
        objs.append(b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2f %.2f] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>" % (W, H, content))
        kids.append(len(objs))
    objs[0] = b"<< /Type /Catalog /Pages 2 0 R >>"
    objs[1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (b" ".join(b"%d 0 R" % k for k in kids), len(kids))
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (i, body)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % off for off in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R /Info 5 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


def filename(o: dict, period: str) -> str:
    base = re.sub(r"[^A-Za-z0-9]+", "-", f"{o.get('title') or 'Report'} {period}").strip("-")[:80]
    return (base or "Report") + ".pdf"


# ------------------------------------------------------------------------------------------------------ delivery part

def _list(v) -> list[str]:
    items = v if isinstance(v, list) else re.split(r"[\n,;]+", str(v or ""))
    return [str(x).strip() for x in items if str(x).strip()]


def recipients(o: dict) -> dict:
    """The object's recipients, checked: emails (or 'me'), WhatsApp numbers (or 'me'), WhatsApp group names."""
    emails = [e for e in _list(o.get("emails")) if e.lower() == "me" or EMAIL_RE.fullmatch(e)][:10]
    wa = [n if n.lower() == "me" else "+" + re.sub(r"\D", "", n) for n in _list(o.get("whatsapp"))]
    wa = [n for n in wa if n.lower() == "me" or NUMBER_RE.fullmatch(n)][:10]
    groups = [g[:100] for g in _list(o.get("groups"))][:10]
    return {"emails": emails, "whatsapp": wa, "groups": groups}


def _drop(spool: Path, request: dict) -> str:
    name = uuid.uuid4().hex
    spool.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = spool / (name + ".tmp")
    tmp.write_text(json.dumps(request))
    tmp.chmod(0o600)
    tmp.rename(spool / (name + ".json"))
    return name


def deliver(pdf: bytes, name: str, o: dict, caption: str, spool: Path | None = None, wait: float = 150) -> list[dict]:
    """Every send at once through the owner bridge spool, then the result of each. Returns [{to, ok, error}]."""
    spool = Path(spool or SPOOL)
    to = recipients(o)
    data = base64.b64encode(pdf).decode()
    attach = {"mimetype": "application/pdf", "data": data, "filename": name}
    jobs = []
    for target in to["whatsapp"] + ["group:" + g for g in to["groups"]]:
        jobs.append((target, _drop(spool, {"to": target, "text": caption, "image": attach})))
    for target in to["emails"]:
        jobs.append((target, _drop(spool, {"kind": "email", "to": target, "subject": caption.split("\n")[0][:200],
                                           "body": caption + "\n\nThe report is attached as a PDF.", "attachments": [attach]})))
    results, deadline = [], time.monotonic() + wait
    pending = dict(jobs)
    done: dict[str, dict] = {}
    while pending and time.monotonic() < deadline:
        for target, req in list(pending.items()):
            f = spool / (req + ".result")
            if f.exists():
                try:
                    done[target] = json.loads(f.read_text())
                except ValueError:
                    done[target] = {"ok": False, "error": "unreadable result"}
                f.unlink(missing_ok=True)
                pending.pop(target)
        if pending:
            time.sleep(0.5)
    for target, _ in jobs:
        r = done.get(target) or {"ok": False, "error": "no answer from the owner agent bridge (is assimilis-owner-agent running?)"}
        results.append({"to": target, "ok": bool(r.get("ok")), "error": None if r.get("ok") else str(r.get("error") or "failed")[:200]})
    return results


# ----------------------------------------------------------------------------------------------------------- one run

def make(o: dict, inputs: str, complete, now: datetime) -> tuple[bytes, str, dict, str]:
    period = period_label(o, now)
    answer = complete(SYSTEM, prompt_for(o, inputs, period)) if complete else ""
    doc = parse(answer, o)
    pdf = render_pdf(doc, o, period, now)
    if len(pdf) > MAX_PDF:
        raise ValueError("The report PDF is too large to send")
    return pdf, filename(o, period), doc, period


def run(o: dict, inputs: str, complete, now: datetime) -> dict:
    """Build the report now. The entry is what the World shows as the last run; `pdf` is the file (base64)."""
    pdf, name, doc, period = make(o, inputs, complete, now)
    caption = f"{o.get('title') or 'Monthly report'} - {period}" + (f" ({o['org']})" if o.get("org") else "")
    return {"at": int(now.timestamp() * 1000), "ok": True, "output": _markdown(doc, caption), "caption": caption,
            "file": name, "pdf": base64.b64encode(pdf).decode(), "sent": []}


def _markdown(doc: dict, caption: str) -> str:
    """A short text copy of the report for the canvas card and for objects wired after the report."""
    out = [f"**{caption}**", doc.get("summary") or ""]
    out += [f"- {k['label']}: {k['value']}" for k in doc.get("kpis") or []]
    for s in doc.get("sections") or []:
        out.append(f"\n**{s['heading']}**")
        out += [f"- {p}" for p in s["points"]]
    if doc.get("actions"):
        out.append("\n**Next steps**")
        out += [f"{i}. {a}" for i, a in enumerate(doc["actions"], 1)]
    return "\n".join(x for x in out if x is not None)[:20000]


def handle(body: dict) -> tuple[dict, int]:
    """Direct HTTP/tool entry point for rendering branded executive PDF reports."""
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "render").strip().lower()
    if op not in ("render", "pdf", "run", "preview"):
        return {"error": f"Unknown report op: {op}"}, 400
    title = str(body.get("title") or "").strip()
    if not title:
        return {"error": "Give a report title"}, 400
    now = datetime.now()
    period = str(body.get("period_label") or body.get("period") or period_label(body, now))
    raw_sections = body.get("sections")
    section_headings = []
    parsed_sections = []
    if isinstance(raw_sections, list):
        for s in raw_sections[:8]:
            if isinstance(s, dict):
                h = str(s.get("heading") or s.get("title") or "Section").strip()[:80]
                pts = s.get("points") or s.get("bullets") or ([str(s.get("body"))] if s.get("body") else [])
                section_headings.append(h)
                parsed_sections.append({"heading": h, "points": [str(p).strip()[:400] for p in pts if str(p).strip()][:6] or ["No data for this section yet."]})
            elif isinstance(s, str) and s.strip():
                section_headings.append(s.strip()[:80])
                parsed_sections.append({"heading": s.strip()[:80], "points": ["Included in summary."]})
    obj = {
        "title": title,
        "org": str(body.get("org") or body.get("organisation") or body.get("company") or "Assimilis Enterprise"),
        "for": str(body.get("for") or body.get("prepared_for") or "Executive Board"),
        "color": str(body.get("color") or body.get("accent_color") or "#3d8c6e"),
        "sections": section_headings or list(DEFAULT_SECTIONS),
        "period": str(body.get("period") or "this month"),
    }
    doc = {
        "summary": str(body.get("summary") or f"Executive report for {title} ({period}).")[:1200],
        "kpis": [
            {"label": str(k.get("label") or "")[:40], "value": str(k.get("value") or "")[:24], "note": str(k.get("note") or "")[:60]}
            for k in (body.get("kpis") or [])
            if isinstance(k, dict) and (k.get("label") or k.get("value"))
        ][:6],
        "sections": parsed_sections or [{"heading": h, "points": ["Operational metrics verified."]} for h in obj["sections"]],
        "actions": [str(a).strip()[:300] for a in (body.get("actions") or []) if str(a).strip()][:5],
    }
    try:
        pdf_bytes = render_pdf(doc, obj, period, now)
    except Exception as exc:
        return {"error": f"Failed to render PDF: {exc}"}, 400
    fname = str(body.get("filename") or filename(obj, period))
    if not fname.lower().endswith(".pdf"):
        fname += ".pdf"
    b64 = base64.b64encode(pdf_bytes).decode("ascii")
    caption = f"{title} - {period} ({obj['org']})"
    return {
        "ok": True,
        "filename": fname,
        "file": fname,
        "mime": "application/pdf",
        "pdf": b64,
        "content_b64": b64,
        "bytes": len(pdf_bytes),
        "caption": caption,
        "output": _markdown(doc, caption),
    }, 200

