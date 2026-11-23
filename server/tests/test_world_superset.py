"""Tests for Apache Superset · assimilated (apache/superset, Apache-2.0).

Covers:
1. Licence & attribution (Apache-2.0 NOTICE, SUPERSET-LICENSE, SUPERSET-NOTICE, NOTICE.md, SOURCE.json).
2. Reproducible asset generator (`gen_superset_ui.mjs --check`), AntD-v6 tokens, 18 categorical & 55 sequential schemes,
   SQL keywords, scoped `.superset-app` CSS, and `window.SupersetUI` SVG chart renderer.
3. Standalone full GUI (`superset.html`, `superset-app.js`), canvas card (`PLUG_NATIVE.superset`), and live sync.
4. Backend `world_superset.handle(...)` SQLite auto-sync from live World stores, read-only SQL Lab + write blocking,
   aggregated `chart_data` filters, chart/dashboard/query CRUD, CSV upload/drop, and formula-safe CSV export.
5. HTTP routing in `routes.py` (`GET /superset`, `POST /api/world/superset`).
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

WEBUI = Path(__file__).resolve().parents[1]
REPO = WEBUI.parent
COMPS = REPO / "components" / "superset"
VENDOR = WEBUI / "static" / "vendor" / "superset"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node.js required for JS/generator checks")


def test_licence_and_attribution():
    assert COMPS.is_dir()
    source = json.loads((COMPS / "SOURCE.json").read_text(encoding="utf-8"))
    assert "apache/superset" in source["repo"]
    assert source["licence"] == "Apache-2.0"

    assert (WEBUI / "static" / "third_party" / "SUPERSET-LICENSE").is_file()
    assert (WEBUI / "static" / "third_party" / "SUPERSET-NOTICE").is_file()
    notice = (REPO / "NOTICE.md").read_text(encoding="utf-8")
    assert "apache/superset" in notice and "Apache-2.0" in notice

    catalog = json.loads((WEBUI / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
    sp = next(p for p in catalog["plugins"] if p["id"] == "superset")
    assert sp["connect"]["gui"] == "../superset"
    assert sp["comes_in"] == "code"
    assert sp["licence"] == "Apache-2.0"


@needs_node
def test_ui_generator_tokens_and_exports():
    res = subprocess.run(
        [NODE, str(WEBUI / "scripts" / "gen_superset_ui.mjs"), "--check"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stdout + res.stderr

    css = (VENDOR / "superset.css").read_text(encoding="utf-8")
    scoped = (VENDOR / "superset-scoped.css").read_text(encoding="utf-8")
    for token in ("--sp-color-primary:", "--sp-color-bg-container:", "--sp-border-radius:"):
        assert token in css, f"Missing {token} in superset.css"
        assert token in scoped, f"Missing {token} in superset-scoped.css"
    assert ".superset-app" in scoped
    assert ".superset-shell" in css

    for js_file in (
        VENDOR / "superset.js",
        WEBUI / "static" / "superset-app.js",
        WEBUI / "static" / "assimilis-notes.js",
    ):
        chk = subprocess.run([NODE, "--check", str(js_file)], capture_output=True, text=True, check=False)
        assert chk.returncode == 0, f"{js_file.name}: {chk.stderr}"

    vm_res = subprocess.run(
        [
            NODE,
            "-e",
            f"const ui = require({json.dumps(str(VENDOR / 'superset.js'))}); "
            "const bar = ui.renderChartSvg({viz_type:'echarts_timeseries_bar', dimension:'k', metric_alias:'v'}, [{k:'A', v:12}]); "
            "const pie = ui.renderChartSvg({viz_type:'pie', dimension:'k', metric_alias:'v'}, [{k:'A', v:12}, {k:'B', v:8}]); "
            "const kpi = ui.renderChartSvg({viz_type:'big_number', metric_alias:'v', number_format:'$,.2f'}, [{v:42.5}]); "
            "console.log(JSON.stringify({cat: ui.CATEGORICAL_SCHEMES.length, seq: ui.SEQUENTIAL_SCHEMES.length, kw: ui.SQL_KEYWORDS.length, hasBar: bar.includes('<rect'), hasPie: pie.includes('<path'), kpi}));",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    info = json.loads(vm_res.stdout)
    assert info["cat"] == 18 and info["seq"] == 55 and info["kw"] >= 60
    assert info["hasBar"] and info["hasPie"] and "$42.50" in info["kpi"]


def test_canvas_and_standalone_sync_wiring():
    notes_js = (WEBUI / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    app_js = (WEBUI / "static" / "superset-app.js").read_text(encoding="utf-8")
    sp_html = (WEBUI / "static" / "superset.html").read_text(encoding="utf-8")

    assert "PLUG_NATIVE.superset" in notes_js
    assert 'class="superset-app"' in notes_js
    assert "spToggleEmbed" in notes_js
    assert "spRunSql" in notes_js
    assert "spSync" in notes_js
    assert "supersetSync" in notes_js
    assert "BroadcastChannel('assimilis-superset')" in notes_js

    assert "BroadcastChannel('assimilis-superset')" in app_js
    assert "api/world/superset" in app_js
    assert "supersetSync" in app_js

    assert "vendor/superset/superset.css" in sp_html
    assert "vendor/superset/superset.js" in sp_html
    assert "superset-app.js" in sp_html


@pytest.fixture()
def sp_mod(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_SUPERSET_DIR", str(tmp_path))
    monkeypatch.setenv("ASSIMILIS_PROJECTS_DIR", str(tmp_path / "projects"))
    monkeypatch.setenv("ASSIMILIS_CHATWOOT_DIR", str(tmp_path / "chatwoot"))
    from api import world_superset
    return world_superset


def test_sqlite_sync_readonly_sql_charts_and_csv(sp_mod):
    snap = sp_mod.handle({"op": "refresh_sources"})
    t_names = {t["name"] for t in snap["tables"]}
    assert {
        "chatwoot_conversations",
        "openseo_audits",
        "projects_catalog",
        "project_work_packages",
        "project_time_logs",
        "assimilis_bookings",
        "ai_usage_summary",
        "assimilis_business_records",
    } <= t_names
    assert len(snap["dashboards"]) >= 1
    assert len(snap["charts"]) >= 6

    # Upload custom CSV & query it
    up = sp_mod.handle({
        "op": "upload_csv",
        "table": "Q1 Sales",
        "csv": "region,revenue,formula_col\nNorth,4200,ok\nSouth,1800,=cmd|'/C calc'!A0\n",
    })
    assert up["uploaded_table"] == "q1_sales"
    assert up["uploaded_rows"] == 2

    res = sp_mod.handle({"op": "sql_run", "sql": "SELECT region, SUM(revenue) AS rev FROM q1_sales GROUP BY region ORDER BY rev DESC;"})
    assert res["rowcount"] == 2
    assert res["rows"][0]["region"] == "North"
    assert res["rows"][0]["rev"] == 4200

    # Block destructive or multi-statement SQL
    for bad in (
        "DROP TABLE q1_sales",
        "DELETE FROM q1_sales",
        "INSERT INTO q1_sales VALUES ('X', 1, 'a')",
        "ATTACH DATABASE '/tmp/x.db' AS x",
        "SELECT 1; SELECT 2",
    ):
        with pytest.raises(sp_mod.SupersetError):
            sp_mod.handle({"op": "sql_run", "sql": bad})

    # Formula-safe CSV export
    exp = sp_mod.handle({"op": "export_csv", "table": "q1_sales"})
    assert "'=cmd|'/C calc'!A0" in exp["csv"]

    # Chart aggregation & filter
    cd = sp_mod.handle({
        "op": "chart_data",
        "table": "q1_sales",
        "viz_type": "echarts_timeseries_bar",
        "dimension": "region",
        "metric_col": "revenue",
        "aggregate": "SUM",
        "filters": [{"column": "region", "operator": "EQUALS", "value": "North"}],
    })
    assert cd["rows"] == [{"region": "North", "value": 4200.0}]

    # Save & delete chart
    saved = sp_mod.handle({
        "op": "chart_save",
        "chart": {
            "id": "chart-test-1",
            "title": "Q1 Test Chart",
            "viz_type": "pie",
            "table": "q1_sales",
            "dimension": "region",
            "metric_col": "revenue",
            "aggregate": "SUM",
        },
    })
    assert any(c["id"] == "chart-test-1" for c in saved["charts"])
    after_del = sp_mod.handle({"op": "chart_delete", "id": "chart-test-1"})
    assert not any(c["id"] == "chart-test-1" for c in after_del["charts"])

    # Drop custom CSV table; prevent dropping synced table
    after_drop = sp_mod.handle({"op": "table_drop", "table": "q1_sales"})
    assert "q1_sales" not in {t["name"] for t in after_drop["tables"]}
    with pytest.raises(sp_mod.SupersetError):
        sp_mod.handle({"op": "table_drop", "table": "chatwoot_conversations"})


def test_routes_wired():
    routes = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path in ("/superset", "/superset/", "/superset.html"):' in routes
    assert 'if parsed.path == "/api/world/superset":' in routes
    assert "world_superset.handle" in routes
