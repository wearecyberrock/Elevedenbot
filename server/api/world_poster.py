"""Programmatic Design & Poster Composer for Assimilis World.

POST /api/world/poster {op: ...}

Authors enterprise marketing posters, product flyers, social campaign cards, event posters, and
executive infographics using brand tokens/palettes and layout templates, exporting genuine SVG markup,
high-resolution PNG (Pillow), and print-ready PDF bytes directly from agent or user calls.

State is stored in <STATE_DIR>/assimilis-poster.json and <STATE_DIR>/posters/
(overridable via at_root() or ASSIMILIS_POSTER_DIR).
"""
from __future__ import annotations

import base64
import contextvars
import html
import io
import json
import os
import re
import threading
import time
import uuid
import zlib
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator

TEMPLATES: dict[str, dict[str, Any]] = {
    "campaign_poster": {
        "id": "campaign_poster",
        "name": "Marketing Campaign Poster",
        "description": "High-impact hero headline, brand badge bar, KPI stat cards, and bold CTA footer",
        "default_size": "a3",
    },
    "product_flyer": {
        "id": "product_flyer",
        "name": "Product Launch Flyer",
        "description": "Feature showcase grid, pricing/offer callout badge, and retail/digital CTA",
        "default_size": "letter",
    },
    "social_card": {
        "id": "social_card",
        "name": "Social Media & Announcement Card",
        "description": "Square 1:1 or 9:16 story graphic with punchy typography and brand accents",
        "default_size": "square",
    },
    "event_poster": {
        "id": "event_poster",
        "name": "Event & Keynote Poster",
        "description": "Large-format event poster with date/venue ribbon, speaker/agenda highlights, and registration CTA",
        "default_size": "poster_24x36",
    },
    "executive_infographic": {
        "id": "executive_infographic",
        "name": "Executive KPI Infographic",
        "description": "Data-driven enterprise visual summary with metric bars, highlights, and brand header",
        "default_size": "a3",
    },
}

SIZES: dict[str, tuple[int, int]] = {
    "a3": (1200, 1697),
    "letter": (1275, 1650),
    "square": (1080, 1080),
    "story": (1080, 1920),
    "poster_24x36": (1440, 2160),
}

DEFAULT_BRAND = {
    "name": "Assimilis Enterprise",
    "primary_color": "#3d8c6e",
    "accent_color": "#e61478",
    "bg_color": "#121820",
    "text_color": "#f4f7fa",
}

HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_poster_root", default=None)


class PosterError(ValueError):
    pass


@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope poster catalog and rendered assets to an isolated tenant directory."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _state_dir() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx)
    override = os.environ.get("ASSIMILIS_POSTER_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _state_file() -> Path:
    return _state_dir() / "assimilis-poster.json"


def _posters_dir() -> Path:
    return _state_dir() / "posters"


def _read() -> dict[str, Any]:
    try:
        raw = json.loads(_state_file().read_text(encoding="utf-8"))
        if isinstance(raw, dict) and isinstance(raw.get("posters"), list):
            return {"posters": [p for p in raw["posters"] if isinstance(p, dict) and p.get("id")]}
    except (OSError, ValueError):
        pass
    return {"posters": []}


def _write(db: dict[str, Any]) -> None:
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _new_id(prefix: str = "pst") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _text(raw: Any, most: int, what: str = "", need: bool = False) -> str:
    s = " ".join(str(raw or "").split())[:most]
    if need and not s:
        raise PosterError(f"Give {what}")
    return s


def _color(raw: Any, fallback: str) -> str:
    s = str(raw or "").strip()
    if HEX_COLOR_RE.match(s):
        if len(s) == 4:
            return "#" + "".join(ch * 2 for ch in s[1:])
        return s.lower()
    return fallback


def _hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    c = _color(hex_color, "#3d8c6e").lstrip("#")
    return int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)


def _render_svg(spec: dict[str, Any]) -> str:
    w, h = spec["width"], spec["height"]
    brand = spec["brand"]
    bg = brand["bg_color"]
    pri = brand["primary_color"]
    acc = brand["accent_color"]
    txt = brand["text_color"]
    title = html.escape(spec["title"])
    subtitle = html.escape(spec.get("subtitle") or "")
    headline = html.escape(spec.get("headline") or spec["title"])
    body_text = spec.get("body") or ""
    cta = html.escape(spec.get("cta") or "Learn More")
    bname = html.escape(brand["name"])
    badges = [html.escape(str(b)) for b in (spec.get("badges") or [])[:6]]
    metrics = [m for m in (spec.get("metrics") or [])[:6] if isinstance(m, dict)]

    # Wrap body into lines of ~56 chars
    words = str(body_text).split()
    body_lines: list[str] = []
    cur = ""
    for wd in words:
        if len(cur) + len(wd) + 1 <= 58:
            cur = (cur + " " + wd).strip()
        else:
            if cur:
                body_lines.append(cur)
            cur = wd
    if cur:
        body_lines.append(cur)
    body_lines = body_lines[:8]

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">',
        "<defs>",
        f'  <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">',
        f'    <stop offset="0%" stop-color="{bg}"/>',
        f'    <stop offset="100%" stop-color="#1b2432"/>',
        "  </linearGradient>",
        f'  <linearGradient id="heroGrad" x1="0%" y1="0%" x2="100%" y2="0%">',
        f'    <stop offset="0%" stop-color="{pri}"/>',
        f'    <stop offset="100%" stop-color="{acc}"/>',
        "  </linearGradient>",
        "</defs>",
        f'<rect x="0" y="0" width="{w}" height="{h}" fill="url(#bgGrad)"/>',
        # Decorative brand geometry
        f'<circle cx="{int(w * 0.88)}" cy="{int(h * 0.14)}" r="{int(w * 0.22)}" fill="{pri}" fill-opacity="0.16"/>',
        f'<circle cx="{int(w * 0.12)}" cy="{int(h * 0.85)}" r="{int(w * 0.25)}" fill="{acc}" fill-opacity="0.12"/>',
        # Header bar
        f'<rect x="60" y="56" width="{w - 120}" height="12" rx="6" fill="url(#heroGrad)"/>',
        f'<text x="60" y="116" fill="{pri}" font-family="Helvetica, Arial, sans-serif" font-size="26" font-weight="bold" letter-spacing="2">{bname.upper()}</text>',
        f'<text x="{w - 60}" y="116" text-anchor="end" fill="{txt}" fill-opacity="0.7" font-family="Helvetica, Arial, sans-serif" font-size="20">{html.escape(spec["template"].upper().replace("_", " "))}</text>',
    ]

    # Badges row
    if badges:
        bx = 60
        for b in badges:
            bw = max(130, len(b) * 14 + 36)
            if bx + bw > w - 60:
                break
            parts.append(f'<rect x="{bx}" y="148" width="{bw}" height="42" rx="21" fill="{pri}" fill-opacity="0.25" stroke="{pri}" stroke-width="2"/>')
            parts.append(f'<text x="{bx + bw // 2}" y="176" text-anchor="middle" fill="{txt}" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="bold">{b}</text>')
            bx += bw + 16

    # Main Title & Subtitle & Headline
    y_cursor = 260
    parts.append(f'<text x="60" y="{y_cursor}" fill="{txt}" font-family="Helvetica, Arial, sans-serif" font-size="56" font-weight="bold">{title}</text>')
    if subtitle:
        y_cursor += 54
        parts.append(f'<text x="60" y="{y_cursor}" fill="{pri}" font-family="Helvetica, Arial, sans-serif" font-size="30" font-weight="bold">{subtitle}</text>')
    if headline and headline != title:
        y_cursor += 64
        parts.append(f'<rect x="60" y="{y_cursor - 38}" width="{w - 120}" height="56" rx="10" fill="{acc}" fill-opacity="0.2" stroke="{acc}" stroke-width="1.5"/>')
        parts.append(f'<text x="84" y="{y_cursor}" fill="{txt}" font-family="Helvetica, Arial, sans-serif" font-size="28" font-weight="bold">{headline}</text>')

    # Body paragraph lines
    y_cursor += 70
    for bl in body_lines:
        parts.append(f'<text x="60" y="{y_cursor}" fill="{txt}" fill-opacity="0.9" font-family="Helvetica, Arial, sans-serif" font-size="24">{html.escape(bl)}</text>')
        y_cursor += 38

    # Metrics / KPI cards grid
    if metrics:
        y_cursor += 30
        cols = min(3, len(metrics))
        gap = 24
        card_w = (w - 120 - gap * (cols - 1)) // cols
        card_h = 150
        for idx, m in enumerate(metrics):
            r = idx // cols
            c = idx % cols
            cx = 60 + c * (card_w + gap)
            cy = y_cursor + r * (card_h + gap)
            mlabel = html.escape(str(m.get("label") or "Metric")[:32])
            mval = html.escape(str(m.get("value") or "—")[:24])
            parts.append(f'<rect x="{cx}" y="{cy}" width="{card_w}" height="{card_h}" rx="16" fill="#1e293b" stroke="{pri}" stroke-width="2"/>')
            parts.append(f'<text x="{cx + 24}" y="{cy + 50}" fill="{pri}" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="bold">{mlabel}</text>')
            parts.append(f'<text x="{cx + 24}" y="{cy + 110}" fill="{txt}" font-family="Helvetica, Arial, sans-serif" font-size="42" font-weight="bold">{mval}</text>')

    # CTA Footer Banner
    cta_y = h - 160
    parts.append(f'<rect x="60" y="{cta_y}" width="{w - 120}" height="96" rx="20" fill="url(#heroGrad)"/>')
    parts.append(f'<text x="{w // 2}" y="{cta_y + 60}" text-anchor="middle" fill="{txt}" font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="bold">{cta}</text>')
    parts.append("</svg>")
    return "\n".join(parts)


def _render_png(spec: dict[str, Any]) -> bytes:
    from PIL import Image, ImageDraw

    w, h = spec["width"], spec["height"]
    brand = spec["brand"]
    bg_rgb = _hex_to_rgb(brand["bg_color"])
    pri_rgb = _hex_to_rgb(brand["primary_color"])
    acc_rgb = _hex_to_rgb(brand["accent_color"])
    txt_rgb = _hex_to_rgb(brand["text_color"])

    img = Image.new("RGB", (w, h), bg_rgb)
    draw = ImageDraw.Draw(img)

    # Top accent banner
    draw.rectangle([60, 56, w - 60, 72], fill=pri_rgb)
    draw.rectangle([w // 2, 56, w - 60, 72], fill=acc_rgb)

    # Decorative blocks
    draw.ellipse([w - 340, 90, w - 60, 370], outline=pri_rgb, width=6)
    draw.rectangle([60, 100, w - 60, 190], fill=(24, 34, 48), outline=pri_rgb, width=2)
    draw.text((84, 120), brand["name"].upper(), fill=pri_rgb)
    draw.text((84, 150), spec["title"][:80], fill=txt_rgb)

    # Headline & Body panel
    draw.rectangle([60, 220, w - 60, 480], fill=(28, 39, 54), outline=acc_rgb, width=3)
    draw.text((88, 250), (spec.get("subtitle") or spec["template"].upper())[:90], fill=pri_rgb)
    draw.text((88, 295), (spec.get("headline") or spec["title"])[:90], fill=txt_rgb)
    body_str = str(spec.get("body") or "")
    for i in range(0, min(len(body_str), 320), 64):
        draw.text((88, 345 + (i // 64) * 24), body_str[i : i + 64], fill=txt_rgb)

    # Metrics cards
    metrics = [m for m in (spec.get("metrics") or [])[:6] if isinstance(m, dict)]
    if metrics:
        cols = min(3, len(metrics))
        gap = 24
        card_w = (w - 120 - gap * (cols - 1)) // cols
        card_h = 140
        for idx, m in enumerate(metrics):
            r = idx // cols
            c = idx % cols
            cx = 60 + c * (card_w + gap)
            cy = 520 + r * (card_h + gap)
            draw.rectangle([cx, cy, cx + card_w, cy + card_h], fill=(30, 41, 59), outline=pri_rgb, width=3)
            draw.text((cx + 20, cy + 28), str(m.get("label") or "Metric")[:32], fill=pri_rgb)
            draw.text((cx + 20, cy + 72), str(m.get("value") or "—")[:24], fill=txt_rgb)

    # Bottom CTA bar
    cta_y = h - 150
    draw.rectangle([60, cta_y, w - 60, cta_y + 88], fill=pri_rgb, outline=acc_rgb, width=3)
    draw.text((96, cta_y + 34), (spec.get("cta") or "Learn More")[:80], fill=txt_rgb)

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _render_pdf(spec: dict[str, Any]) -> bytes:
    """Render a print-ready vector PDF poster using pure-Python PDF 1.4 primitives."""
    pw, ph = 595.28, 841.89
    brand = spec["brand"]
    br, bg, bb = [c / 255.0 for c in _hex_to_rgb(brand["bg_color"])]
    pr, pg, pb = [c / 255.0 for c in _hex_to_rgb(brand["primary_color"])]
    ar, ag, ab = [c / 255.0 for c in _hex_to_rgb(brand["accent_color"])]
    tr, tg, tb = [c / 255.0 for c in _hex_to_rgb(brand["text_color"])]

    def _pdf_esc(s: str) -> bytes:
        raw = str(s or "").encode("cp1252", "replace")
        return raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")

    ops: list[bytes] = [
        b"%.3f %.3f %.3f rg 0 0 %.2f %.2f re f" % (br, bg, bb, pw, ph),
        b"%.3f %.3f %.3f rg 36 %.2f %.2f 10 re f" % (pr, pg, pb, ph - 48, pw - 72),
        b"BT /F2 14 Tf %.3f %.3f %.3f rg 36 %.2f Td (%s) Tj ET" % (pr, pg, pb, ph - 76, _pdf_esc(brand["name"].upper())),
        b"BT /F2 26 Tf %.3f %.3f %.3f rg 36 %.2f Td (%s) Tj ET" % (tr, tg, tb, ph - 116, _pdf_esc(spec["title"][:64])),
    ]
    y = ph - 150
    if spec.get("subtitle"):
        ops.append(b"BT /F2 16 Tf %.3f %.3f %.3f rg 36 %.2f Td (%s) Tj ET" % (pr, pg, pb, y, _pdf_esc(spec["subtitle"][:80])))
        y -= 28
    if spec.get("headline"):
        ops.append(b"%.3f %.3f %.3f rg 36 %.2f %.2f 32 re f" % (ar, ag, ab, y - 10, pw - 72))
        ops.append(b"BT /F2 14 Tf %.3f %.3f %.3f rg 48 %.2f Td (%s) Tj ET" % (tr, tg, tb, y, _pdf_esc(spec["headline"][:80])))
        y -= 44

    body_text = str(spec.get("body") or "")
    words = body_text.split()
    line = ""
    for wd in words:
        if len(line) + len(wd) + 1 <= 72:
            line = (line + " " + wd).strip()
        else:
            ops.append(b"BT /F1 12 Tf %.3f %.3f %.3f rg 36 %.2f Td (%s) Tj ET" % (tr, tg, tb, y, _pdf_esc(line)))
            y -= 18
            line = wd
    if line:
        ops.append(b"BT /F1 12 Tf %.3f %.3f %.3f rg 36 %.2f Td (%s) Tj ET" % (tr, tg, tb, y, _pdf_esc(line)))
        y -= 28

    for m in (spec.get("metrics") or [])[:6]:
        if isinstance(m, dict):
            m_txt = f"{m.get('label', 'Metric')}: {m.get('value', '')}"
            ops.append(b"BT /F2 13 Tf %.3f %.3f %.3f rg 48 %.2f Td (%s) Tj ET" % (pr, pg, pb, y, _pdf_esc(m_txt)))
            y -= 22

    # Footer CTA
    ops.append(b"%.3f %.3f %.3f rg 36 48 %.2f 44 re f" % (pr, pg, pb, pw - 72))
    ops.append(b"BT /F2 16 Tf %.3f %.3f %.3f rg 54 64 Td (%s) Tj ET" % (tr, tg, tb, _pdf_esc(spec.get("cta") or "Learn More")))

    stream = zlib.compress(b"\n".join(ops))
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [7 0 R] /Count 1 >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        b"<< /Title (%s) /Producer (Assimilis Poster Studio) /CreationDate (D:%s) >>"
        % (_pdf_esc(spec["title"]), datetime.now().strftime("%Y%m%d%H%M%S").encode("ascii")),
        b"<< /Length %d /Filter /FlateDecode >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2f %.2f] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>"
        % (pw, ph),
    ]
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, b_obj in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (i, b_obj)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    out += b"".join(b"%010d 00000 n \n" % off for off in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R /Info 5 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


def _snapshot(db: dict[str, Any]) -> dict[str, Any]:
    return {
        "ok": True,
        "posters": db["posters"][-100:],
        "templates": list(TEMPLATES.values()),
        "sizes": {k: {"width": v[0], "height": v[1]} for k, v in SIZES.items()},
        "count": len(db["posters"]),
    }


def handle(body: Any) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "state").strip().lower()
    now = time.time()

    try:
        with _lock:
            db = _read()

            if op == "state":
                return _snapshot(db), 200

            if op == "templates":
                return {
                    "ok": True,
                    "templates": list(TEMPLATES.values()),
                    "sizes": {k: {"width": v[0], "height": v[1]} for k, v in SIZES.items()},
                }, 200

            if op == "list":
                return {"ok": True, "posters": db["posters"][-100:], "count": len(db["posters"])}, 200

            if op == "get":
                pid = _text(body.get("id"), 60, "poster id", need=True)
                p = next((x for x in db["posters"] if x["id"] == pid), None)
                if not p:
                    return {"error": "Poster not found"}, 404
                return {"ok": True, "poster": p}, 200

            if op == "delete":
                pid = _text(body.get("id"), 60, "poster id", need=True)
                before = len(db["posters"])
                db["posters"] = [x for x in db["posters"] if x["id"] != pid]
                if len(db["posters"]) == before:
                    return {"error": "Poster not found"}, 404
                _write(db)
                return {"ok": True, "deleted": pid, "state": _snapshot(db)}, 200

            if op == "create":
                raw = body.get("poster") if isinstance(body.get("poster"), dict) else body
                title = _text(raw.get("title"), 140, "poster title", need=True)
                tpl_key = str(raw.get("template") or "campaign_poster").strip().lower()
                if tpl_key not in TEMPLATES:
                    raise PosterError(f"Unknown template: {tpl_key}; choose from {', '.join(TEMPLATES)}")
                size_key = str(raw.get("size") or TEMPLATES[tpl_key]["default_size"]).strip().lower()
                if size_key not in SIZES:
                    raise PosterError(f"Unknown size: {size_key}; choose from {', '.join(SIZES)}")
                width, height = SIZES[size_key]

                raw_brand = raw.get("brand") if isinstance(raw.get("brand"), dict) else {}
                brand = {
                    "name": _text(raw_brand.get("name") or DEFAULT_BRAND["name"], 80),
                    "primary_color": _color(raw_brand.get("primary_color"), DEFAULT_BRAND["primary_color"]),
                    "accent_color": _color(raw_brand.get("accent_color"), DEFAULT_BRAND["accent_color"]),
                    "bg_color": _color(raw_brand.get("bg_color"), DEFAULT_BRAND["bg_color"]),
                    "text_color": _color(raw_brand.get("text_color"), DEFAULT_BRAND["text_color"]),
                }

                req_formats = raw.get("formats")
                if isinstance(req_formats, list) and req_formats:
                    formats = [str(f).strip().lower() for f in req_formats if str(f).strip().lower() in ("svg", "png", "pdf")]
                    if not formats:
                        raise PosterError("Supported formats are svg, png, pdf")
                else:
                    formats = ["svg", "png", "pdf"]

                pid = _text(raw.get("id"), 60) or _new_id("pst")
                spec = {
                    "id": pid,
                    "title": title,
                    "subtitle": _text(raw.get("subtitle"), 180),
                    "headline": _text(raw.get("headline") or title, 180),
                    "body": _text(raw.get("body") or raw.get("description"), 1200),
                    "cta": _text(raw.get("cta") or "Discover More", 100),
                    "template": tpl_key,
                    "size": size_key,
                    "width": width,
                    "height": height,
                    "brand": brand,
                    "badges": [_text(b, 40) for b in (raw.get("badges") or [])[:6] if _text(b, 40)],
                    "metrics": [
                        {"label": _text(m.get("label"), 40), "value": _text(m.get("value"), 32)}
                        for m in (raw.get("metrics") or [])[:6]
                        if isinstance(m, dict) and (m.get("label") or m.get("value"))
                    ],
                    "formats": formats,
                    "created_at": now,
                }

                pdir = _posters_dir()
                pdir.mkdir(parents=True, exist_ok=True)
                artifacts: dict[str, Any] = {}

                if "svg" in formats:
                    svg_str = _render_svg(spec)
                    svg_path = pdir / f"{pid}.svg"
                    svg_path.write_text(svg_str, encoding="utf-8")
                    artifacts["svg"] = {
                        "filename": f"{pid}.svg",
                        "path": str(svg_path),
                        "mime": "image/svg+xml",
                        "content": svg_str,
                        "content_b64": base64.b64encode(svg_str.encode("utf-8")).decode("ascii"),
                        "bytes": len(svg_str.encode("utf-8")),
                    }

                if "png" in formats:
                    png_bytes = _render_png(spec)
                    png_path = pdir / f"{pid}.png"
                    png_path.write_bytes(png_bytes)
                    artifacts["png"] = {
                        "filename": f"{pid}.png",
                        "path": str(png_path),
                        "mime": "image/png",
                        "content_b64": base64.b64encode(png_bytes).decode("ascii"),
                        "bytes": len(png_bytes),
                        "width": width,
                        "height": height,
                    }

                if "pdf" in formats:
                    pdf_bytes = _render_pdf(spec)
                    pdf_path = pdir / f"{pid}.pdf"
                    pdf_path.write_bytes(pdf_bytes)
                    artifacts["pdf"] = {
                        "filename": f"{pid}.pdf",
                        "path": str(pdf_path),
                        "mime": "application/pdf",
                        "content_b64": base64.b64encode(pdf_bytes).decode("ascii"),
                        "bytes": len(pdf_bytes),
                    }

                poster_entry = {**spec, "artifacts": artifacts}
                db["posters"] = [x for x in db["posters"] if x["id"] != pid]
                db["posters"].append(poster_entry)
                _write(db)
                return {"ok": True, "poster": poster_entry, "artifacts": artifacts, "state": _snapshot(db)}, 200

    except PosterError as exc:
        return {"error": str(exc)}, 400
    return {"error": f"Unknown poster op: {op}"}, 400
