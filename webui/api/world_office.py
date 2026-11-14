"""Microsoft files for Assimilis World (owner, 2026-11-14): the fastest Microsoft setup needs no sign-in.

Excel (.xlsx), Word (.docx) and Access (.accdb / .mdb) files are read on the server and become tables, text and
records; records can go back out as an Excel file. Access needs `mdbtools` on the server (apt install mdbtools).
Microsoft 365 online (Outlook, OneDrive, Excel online) connects through ClawLink or Composio; Excel and Access on a
person's own PC are driven by the Assimilis Desktop companion (clean-room, next step).
"""
from __future__ import annotations

import base64
import csv
import io
import shutil
import subprocess
import tempfile
from pathlib import Path

MAX_FILE = 15 * 1024 * 1024
MAX_ROWS = 2000
MAX_COLS = 60


def _cell(v):
    if v is None:
        return ""
    if hasattr(v, "isoformat"):
        return v.isoformat()[:19]
    return str(v)[:2000]


def read(name: str, data_b64: str) -> tuple[dict, int]:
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
        return {"kind": "excel", "sheets": sheets}, 200
    if ext == ".docx":
        if not raw.startswith(b"PK"):
            return {"error": "Not a Word file"}, 400
        import docx
        d = docx.Document(io.BytesIO(raw))
        text = "\n".join(p.text for p in d.paragraphs)[:200000]
        tables = [[[c.text[:2000] for c in row.cells][:MAX_COLS] for row in t.rows][:MAX_ROWS] for t in d.tables[:20]]
        return {"kind": "word", "text": text, "tables": tables}, 200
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
        return {"kind": "access", "sheets": tables}, 200
    return {"error": "Send an Excel (.xlsx), Word (.docx) or Access (.accdb, .mdb) file"}, 400


def to_xlsx(sheet: str, rows) -> tuple[dict, int]:
    if not isinstance(rows, list) or len(rows) > MAX_ROWS + 1:
        return {"error": "Send rows (a list of lists)"}, 400
    import openpyxl
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = str(sheet or "Sheet1")[:31] or "Sheet1"
    for r in rows:
        ws.append([("'" + v if isinstance(v, str) and v[:1] in "=+-@" else v) for v in (r if isinstance(r, list) else [r])][:MAX_COLS])
    buf = io.BytesIO()
    wb.save(buf)
    return {"name": ws.title + ".xlsx", "data": base64.b64encode(buf.getvalue()).decode()}, 200


def handle(body: dict) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    if body.get("op") == "read":
        return read(body.get("name"), body.get("data"))
    if body.get("op") == "xlsx":
        return to_xlsx(body.get("sheet"), body.get("rows"))
    return {"error": "Unknown op"}, 400
