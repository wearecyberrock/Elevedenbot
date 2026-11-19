"""Microsoft Office files & Executive Document Suite for Assimilis World.

Excel (.xlsx), Word (.docx), PowerPoint (.pptx) and Access (.accdb / .mdb) files are read on the server
and become tables, text, slides and records; records and reports can be exported as formula-capable Excel (.xlsx),
styled Word (.docx) business documents (contracts, proposals, memos, invoices), or native PowerPoint (.pptx) slide decks.
"""
from __future__ import annotations

import base64
import csv
import html
import io
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

MAX_FILE = 15 * 1024 * 1024
MAX_ROWS = 2000
MAX_COLS = 60

FORBIDDEN_SHEET_RE = re.compile(r"[:\\/?*\[\]]+")
DANGEROUS_FORMULA_RE = re.compile(
    r"^\s*=\s*(?:CMD|powershell|bash|sh|HYPERLINK|WEBSERVICE|FILTERXML|IMPORTXML|IMPORTHTML|IMPORTDATA|IMPORTRANGE|CALL|EXEC|REGISTER|SYSTEM)\b",
    re.I,
)
SAFE_FORMULA_RE = re.compile(
    r"^\s*=\s*(?:SUM|AVERAGE|MIN|MAX|COUNT|COUNTA|COUNTIF|SUMIF|IF|ROUND|ABS|VLOOKUP|INDEX|MATCH|TODAY|NOW|CONCATENATE|LEFT|RIGHT|MID|LEN|A-Z0-9_.\s+\-*/(),:$]+)$",
    re.I,
)


def _cell(v: Any) -> str:
    if v is None:
        return ""
    if hasattr(v, "isoformat"):
        return v.isoformat()[:19]
    return str(v)[:2000]


def _sanitize_sheet_title(raw: Any) -> str:
    cleaned = FORBIDDEN_SHEET_RE.sub("_", str(raw or "Sheet1")).strip(" '")
    cleaned = " ".join(cleaned.split())[:31]
    return cleaned or "Sheet1"


def read(name: str, data_b64: str) -> tuple[dict[str, Any], int]:
    try:
        raw = base64.b64decode(data_b64 or "", validate=True)
    except Exception:
        return {"error": "Send the file as base64"}, 400
    if not raw or len(raw) > MAX_FILE:
        return {"error": "The file is empty or larger than 15 MB"}, 400
    ext = Path(str(name or "")).suffix.lower()
    if ext in (".xlsx", ".xlsm"):
        if not raw.startswith(b"PK"):
            return {"error": "Not an Excel file"}, 400
        import openpyxl
        try:
            wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
            sheets = []
            for ws in wb.worksheets[:20]:
                rows = []
                for r in ws.iter_rows(values_only=True):
                    if len(rows) >= MAX_ROWS:
                        break
                    rows.append([_cell(v) for v in list(r)[:MAX_COLS]])
                while rows and not any(rows[-1]):
                    rows.pop()
                sheets.append({"name": ws.title, "rows": rows})
            return {"ok": True, "kind": "excel", "sheets": sheets}, 200
        except (zipfile.BadZipFile, KeyError, ValueError, OSError) as exc:
            return {"error": f"Invalid or corrupted Excel file: {exc}"}, 400
    if ext == ".docx":
        if not raw.startswith(b"PK"):
            return {"error": "Not a Word file"}, 400
        import docx
        try:
            d = docx.Document(io.BytesIO(raw))
            text = "\n".join(p.text for p in d.paragraphs)[:200000]
            tables = [[[c.text[:2000] for c in row.cells][:MAX_COLS] for row in t.rows][:MAX_ROWS] for t in d.tables[:20]]
            return {"ok": True, "kind": "word", "text": text, "tables": tables}, 200
        except (zipfile.BadZipFile, KeyError, ValueError, OSError) as exc:
            return {"error": f"Invalid or corrupted Word file: {exc}"}, 400
    if ext == ".pptx":
        if not raw.startswith(b"PK"):
            return {"error": "Not a PowerPoint file"}, 400
        try:
            with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
                slide_names = sorted(
                    [n for n in zf.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)],
                    key=lambda s: int(re.search(r"(\d+)", s).group(1)),
                )
                slides_out = []
                for idx, sname in enumerate(slide_names[:50], start=1):
                    xml_bytes = zf.read(sname)
                    root = ET.fromstring(xml_bytes)
                    texts = [el.text.strip() for el in root.iter() if el.tag.endswith("}t") and el.text and el.text.strip()]
                    slides_out.append({"slide": idx, "title": texts[0] if texts else f"Slide {idx}", "texts": texts})
                full_text = "\n".join("\n".join(s["texts"]) for s in slides_out)[:200000]
                return {"ok": True, "kind": "powerpoint", "slides": slides_out, "text": full_text}, 200
        except (zipfile.BadZipFile, ET.ParseError, KeyError, ValueError, OSError) as exc:
            return {"error": f"Invalid or corrupted PowerPoint file: {exc}"}, 400
    if ext in (".accdb", ".mdb"):
        if not shutil.which("mdb-tables") or not shutil.which("mdb-export"):
            return {"error": "Reading Access files needs mdbtools on the server (sudo apt install mdbtools)", "needs": "mdbtools"}, 501
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / ("db" + ext)
            path.write_bytes(raw)
            names = subprocess.run(["mdb-tables", "-1", str(path)], capture_output=True, text=True, timeout=30).stdout.split("\n")
            tables = []
            for t in [n for n in names if n.strip()][:30]:
                out = subprocess.run(["mdb-export", str(path), t], capture_output=True, text=True, timeout=60).stdout
                rows = [r[:MAX_COLS] for r in csv.reader(io.StringIO(out))][:MAX_ROWS]
                tables.append({"name": t, "rows": rows})
        return {"ok": True, "kind": "access", "sheets": tables}, 200
    return {"error": "Send an Excel (.xlsx), Word (.docx), PowerPoint (.pptx) or Access (.accdb, .mdb) file"}, 400


def _sanitize_excel_value(v: Any, allow_formulas: bool) -> Any:
    if isinstance(v, str):
        if v[:1] in ("=", "+", "-", "@", "\t", "\r"):
            if allow_formulas and v.startswith("="):
                if DANGEROUS_FORMULA_RE.search(v) or "|" in v or "!" in v and "cmd" in v.lower():
                    return "'" + v
                return v
            return "'" + v
    return v


def to_xlsx(sheet: str, rows: Any, *, allow_formulas: bool = False, sheets: list[dict[str, Any]] | None = None, filename: str = "") -> tuple[dict[str, Any], int]:
    import openpyxl

    wb = openpyxl.Workbook()
    if isinstance(sheets, list) and sheets:
        first = True
        used_titles: set[str] = set()
        for sh in sheets[:20]:
            if not isinstance(sh, dict):
                continue
            sh_rows = sh.get("rows")
            if not isinstance(sh_rows, list) or len(sh_rows) > MAX_ROWS + 1:
                return {"error": "Each sheet needs rows (a list of lists)"}, 400
            base_title = _sanitize_sheet_title(sh.get("name") or sh.get("sheet") or "Sheet")
            title = base_title
            counter = 2
            while title in used_titles:
                suffix = f"_{counter}"
                title = base_title[: 31 - len(suffix)] + suffix
                counter += 1
            used_titles.add(title)
            ws = wb.active if first else wb.create_sheet(title=title)
            ws.title = title
            first = False
            for r in sh_rows:
                row_list = r if isinstance(r, list) else [r]
                ws.append([_sanitize_excel_value(v, allow_formulas) for v in row_list][:MAX_COLS])
    else:
        if not isinstance(rows, list) or len(rows) > MAX_ROWS + 1:
            return {"error": "Send rows (a list of lists)"}, 400
        ws = wb.active
        ws.title = _sanitize_sheet_title(sheet)
        for r in rows:
            row_list = r if isinstance(r, list) else [r]
            ws.append([_sanitize_excel_value(v, allow_formulas) for v in row_list][:MAX_COLS])

    buf = io.BytesIO()
    wb.save(buf)
    raw_bytes = buf.getvalue()
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    out_name = str(filename or (wb.active.title + ".xlsx")).strip()
    if not out_name.lower().endswith(".xlsx"):
        out_name += ".xlsx"
    return {
        "ok": True,
        "name": out_name,
        "filename": out_name,
        "mime": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "data": b64,
        "content_b64": b64,
        "bytes": len(raw_bytes),
    }, 200


def to_docx(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    title = " ".join(str(body.get("title") or "").split())[:200]
    if not title:
        return {"error": "Give a document title"}, 400
    subtitle = " ".join(str(body.get("subtitle") or "").split())[:300]
    sections = body.get("sections")
    if sections is not None and not isinstance(sections, list):
        return {"error": "sections must be a list"}, 400

    import docx

    doc = docx.Document()
    doc.add_heading(title, level=0)
    if subtitle:
        p_sub = doc.add_paragraph(subtitle)
        if p_sub.runs:
            p_sub.runs[0].italic = True

    meta = body.get("metadata")
    if isinstance(meta, dict) and meta:
        meta_parts = [f"{k}: {v}" for k, v in list(meta.items())[:10] if v not in (None, "")]
        if meta_parts:
            doc.add_paragraph(" | ".join(meta_parts))

    for sec in (sections or [])[:40]:
        if not isinstance(sec, dict):
            continue
        heading = " ".join(str(sec.get("heading") or sec.get("title") or "").split())[:200]
        if heading:
            doc.add_heading(heading, level=1)
        sec_body = str(sec.get("body") or sec.get("text") or "").strip()
        if sec_body:
            for para in sec_body.split("\n\n"):
                if para.strip():
                    doc.add_paragraph(para.strip()[:8000])
        bullets = sec.get("bullets") or sec.get("points")
        if isinstance(bullets, list):
            for b in bullets[:50]:
                b_txt = str(b or "").strip()
                if b_txt:
                    doc.add_paragraph(b_txt[:1000], style="List Bullet")
        tbl = sec.get("table")
        if isinstance(tbl, dict):
            headers = tbl.get("headers") or []
            t_rows = tbl.get("rows") or []
            if isinstance(headers, list) and headers:
                ncols = min(len(headers), MAX_COLS)
                dtable = doc.add_table(rows=1, cols=ncols)
                hdr_cells = dtable.rows[0].cells
                for ci in range(ncols):
                    hdr_cells[ci].text = str(headers[ci])[:200]
                if isinstance(t_rows, list):
                    for r in t_rows[:MAX_ROWS]:
                        if isinstance(r, (list, tuple)):
                            row_cells = dtable.add_row().cells
                            for ci in range(min(len(r), ncols)):
                                row_cells[ci].text = _cell(r[ci])

    buf = io.BytesIO()
    doc.save(buf)
    raw_bytes = buf.getvalue()
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", title.lower()).strip("-")[:48] or "document"
    out_name = str(body.get("filename") or f"{slug}.docx").strip()
    if not out_name.lower().endswith(".docx"):
        out_name += ".docx"
    return {
        "ok": True,
        "name": out_name,
        "filename": out_name,
        "mime": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "data": b64,
        "content_b64": b64,
        "bytes": len(raw_bytes),
    }, 200


def _build_slide_xml(slide_title: str, bullets: list[str]) -> bytes:
    """Build valid OpenXML slide XML containing title and body text shapes."""
    def _p_run(txt: str, sz: int = 2000, bold: bool = False) -> str:
        b_attr = ' b="1"' if bold else ""
        return (
            "<a:p>"
            f'<a:r><a:rPr lang="en-US" sz="{sz}"{b_attr} dirty="0"/>'
            f"<a:t>{html.escape(txt)}</a:t></a:r>"
            "</a:p>"
        )

    title_p = _p_run(slide_title or "Slide", sz=3200, bold=True)
    body_ps = "".join(_p_run(b, sz=1800, bold=False) for b in (bullets or [""]))

    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
        "<p:cSld><p:spTree>"
        "<p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>"
        "<p:grpSpPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"0\" cy=\"0\"/><a:chOff x=\"0\" y=\"0\"/><a:chExt cx=\"0\" cy=\"0\"/></a:xfrm></p:grpSpPr>"
        "<p:sp>"
        "<p:nvSpPr><p:cNvPr id=\"2\" name=\"Title 1\"/><p:cNvSpPr><a:spLocks noGrp=\"1\"/></p:cNvSpPr><p:nvPr><p:ph type=\"title\"/></p:nvPr></p:nvSpPr>"
        "<p:spPr><a:xfrm><a:off x=\"457200\" y=\"274638\"/><a:ext cx=\"8229600\" cy=\"1143000\"/></a:xfrm></p:spPr>"
        f"<p:txBody><a:bodyPr/><a:lstStyle/>{title_p}</p:txBody>"
        "</p:sp>"
        "<p:sp>"
        "<p:nvSpPr><p:cNvPr id=\"3\" name=\"Content Placeholder 2\"/><p:cNvSpPr><a:spLocks noGrp=\"1\"/></p:cNvSpPr><p:nvPr><p:ph idx=\"1\"/></p:nvPr></p:nvSpPr>"
        "<p:spPr><a:xfrm><a:off x=\"457200\" y=\"1600200\"/><a:ext cx=\"8229600\" cy=\"4525963\"/></a:xfrm></p:spPr>"
        f"<p:txBody><a:bodyPr/><a:lstStyle/>{body_ps}</p:txBody>"
        "</p:sp>"
        "</p:spTree></p:cSld>"
        "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>"
        "</p:sld>"
    )
    return xml.encode("utf-8")


def to_pptx(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    title = " ".join(str(body.get("title") or "").split())[:200]
    if not title:
        return {"error": "Give a presentation title"}, 400
    subtitle = " ".join(str(body.get("subtitle") or "").split())[:300]
    raw_slides = body.get("slides")
    if raw_slides is not None and not isinstance(raw_slides, list):
        return {"error": "slides must be a list"}, 400

    slides_data: list[tuple[str, list[str]]] = []
    if subtitle or not raw_slides:
        slides_data.append((title, [subtitle] if subtitle else ["Assimilis Enterprise Presentation"]))
    for idx, sl in enumerate((raw_slides or [])[:40], start=1):
        if not isinstance(sl, dict):
            continue
        stitle = " ".join(str(sl.get("title") or f"Slide {idx}").split())[:200]
        lines: list[str] = []
        kpis = sl.get("kpis")
        if isinstance(kpis, list):
            for k in kpis[:12]:
                if isinstance(k, dict) and (k.get("label") or k.get("value")):
                    lines.append(f"{k.get('label', 'KPI')}: {k.get('value', '')}")
        bullets = sl.get("bullets") or sl.get("points")
        if isinstance(bullets, list):
            for b in bullets[:20]:
                if str(b or "").strip():
                    lines.append(str(b).strip()[:500])
        if sl.get("body"):
            lines.append(str(sl.get("body")).strip()[:1000])
        if sl.get("notes"):
            lines.append(f"Note: {str(sl.get('notes')).strip()[:400]}")
        slides_data.append((stitle, lines or ["Overview"]))

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        slide_overrides = "".join(
            f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
            for i in range(1, len(slides_data) + 1)
        )
        content_types = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
            + slide_overrides
            + "</Types>"
        )
        zf.writestr("[Content_Types].xml", content_types.encode("utf-8"))

        root_rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>'
            "</Relationships>"
        )
        zf.writestr("_rels/.rels", root_rels.encode("utf-8"))

        sld_id_entries = "".join(
            f'<p:sldId id="{255 + i}" r:id="rId{i}"/>' for i in range(1, len(slides_data) + 1)
        )
        presentation_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            f"<p:sldIdLst>{sld_id_entries}</p:sldIdLst>"
            '<p:sldSz cx="9144000" cy="6858000" type="screen4x3"/>'
            '<p:notesSz cx="6858000" cy="9144000"/>'
            "</p:presentation>"
        )
        zf.writestr("ppt/presentation.xml", presentation_xml.encode("utf-8"))

        pres_rels_entries = "".join(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide{i}.xml"/>'
            for i in range(1, len(slides_data) + 1)
        )
        pres_rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + pres_rels_entries
            + "</Relationships>"
        )
        zf.writestr("ppt/_rels/presentation.xml.rels", pres_rels.encode("utf-8"))

        for i, (stitle, sbullets) in enumerate(slides_data, start=1):
            zf.writestr(f"ppt/slides/slide{i}.xml", _build_slide_xml(stitle, sbullets))

    raw_bytes = buf.getvalue()
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", title.lower()).strip("-")[:48] or "presentation"
    out_name = str(body.get("filename") or f"{slug}.pptx").strip()
    if not out_name.lower().endswith(".pptx"):
        out_name += ".pptx"
    return {
        "ok": True,
        "name": out_name,
        "filename": out_name,
        "mime": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "data": b64,
        "content_b64": b64,
        "bytes": len(raw_bytes),
        "slide_count": len(slides_data),
    }, 200


def handle(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "").strip().lower()
    if op == "read":
        return read(body.get("name") or body.get("filename") or "", body.get("data") or body.get("content_b64") or "")
    if op == "xlsx":
        return to_xlsx(
            body.get("sheet") or "Sheet1",
            body.get("rows"),
            allow_formulas=bool(body.get("allow_formulas", False)),
            sheets=body.get("sheets") if isinstance(body.get("sheets"), list) else None,
            filename=str(body.get("filename") or ""),
        )
    if op == "docx":
        return to_docx(body)
    if op == "pptx":
        return to_pptx(body)
    return {"error": "Unknown op; use read, xlsx, docx, or pptx"}, 400
